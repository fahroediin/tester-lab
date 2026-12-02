import fs from 'fs';
import path from 'path';
import { supabase } from './supabase-client.js';
import { toVideoStoragePath } from './lib/storage-url.js';
import { invalidateUserWorkspaceCache } from './lib/auth-cache.js';
import type { ResolvedStep, DSLConfig } from '../types/index.js';

export interface FlowHistory {
  id: string;
  userId: string;
  username: string;
  folderId?: string | null; // project_id
  suiteId?: string | null;
  acId?: string | null;
  testCaseId?: string | null;
  timestamp: string;
  testSuite: string;
  targetUrl: string;
  status: 'GENERATED' | 'RUNNING' | 'SUCCESS' | 'FAILED';
  generatedCode: string;
  resolvedSteps: ResolvedStep[];
  rawDsl?: DSLConfig | Record<string, unknown>;
  videoUrl?: string;
  runLogs?: string;
  durationMs?: number;
}

interface FlowHistoryRow {
  id: string;
  user_id: string;
  username: string;
  folder_id: string | null;
  suite_id: string | null;
  ac_id?: string | null;
  test_case_id?: string | null;
  timestamp: string;
  test_suite: string;
  target_url: string;
  status: string;
  generated_code: string;
  resolved_steps: unknown;
  raw_dsl: unknown;
  video_url: string | null;
  run_logs: string | null;
  duration_ms: number | null;
}

function rowToFlowHistory(row: FlowHistoryRow): FlowHistory {
  return {
    id: row.id,
    userId: row.user_id,
    username: row.username,
    folderId: row.folder_id || undefined,
    suiteId: row.suite_id || undefined,
    acId: row.ac_id ?? null,
    testCaseId: row.test_case_id ?? null,
    timestamp: row.timestamp,
    testSuite: row.test_suite,
    targetUrl: row.target_url,
    status: row.status as FlowHistory['status'],
    generatedCode: row.generated_code,
    resolvedSteps: Array.isArray(row.resolved_steps) ? (row.resolved_steps as ResolvedStep[]) : [],
    rawDsl: (row.raw_dsl as DSLConfig | Record<string, unknown>) || undefined,
    videoUrl: row.video_url || undefined,
    runLogs: row.run_logs || undefined,
    durationMs: row.duration_ms || undefined
  };
}

/**
 * Normalize a scenario name for identity comparison: trim surrounding whitespace
 * and lowercase, so "Login", "login", and "  Login " are treated as the same
 * scenario. Interior spacing is preserved (only the ends are trimmed). Pure.
 */
export function normalizeScenarioName(name: string | null | undefined): string {
  return (name || '').trim().toLowerCase();
}

/**
 * Whether an existing record shares identity with the target scenario. Identity
 * is (normalized name + project + suite): a generate for the same three targets
 * is an edit of that scenario, not a new one. folderId/suiteId compare by exact
 * value (both null counts as equal, so an unassigned scenario matches only other
 * unassigned ones). Pure; the query lives in findScenarioByIdentity.
 */
export function matchesScenarioIdentity(
  record: { testSuite: string; folderId?: string | null; suiteId?: string | null },
  target: { testSuite: string; folderId?: string | null; suiteId?: string | null }
): boolean {
  const sameName = normalizeScenarioName(record.testSuite) === normalizeScenarioName(target.testSuite);
  const sameFolder = (record.folderId ?? null) === (target.folderId ?? null);
  const sameSuite = (record.suiteId ?? null) === (target.suiteId ?? null);
  return sameName && sameFolder && sameSuite;
}

/**
 * Find the existing scenario record that shares identity (normalized name +
 * project + suite) with the target, for this user. Used by generate to decide
 * whether to update an existing scenario (edit) or insert a new one. Returns the
 * newest match, or undefined when none exists. Case/whitespace on the name is
 * normalized in memory because the DB comparison is case-sensitive.
 */
export async function findScenarioByIdentity(
  userId: string,
  target: { testSuite: string; folderId?: string | null; suiteId?: string | null }
): Promise<FlowHistory | undefined> {
  // Narrow the DB query to the same user + scope; name is matched in memory so
  // trim/case differences still count as the same scenario.
  let query = supabase
    .from('flow_history')
    .select('*')
    .eq('user_id', userId)
    .order('timestamp', { ascending: false });
  query = target.folderId ? query.eq('folder_id', target.folderId) : query.is('folder_id', null);
  query = target.suiteId ? query.eq('suite_id', target.suiteId) : query.is('suite_id', null);

  const { data, error } = await query;
  if (error) {
    console.error('Failed to look up scenario by identity:', error);
    return undefined;
  }
  const match = (data || [])
    .map(rowToFlowHistory)
    .find((rec) => matchesScenarioIdentity(rec, target));
  return match;
}

export async function addHistory(record: Omit<FlowHistory, 'id' | 'timestamp'>): Promise<FlowHistory> {
  const { data, error } = await supabase
    .from('flow_history')
    .insert({
      user_id: record.userId,
      username: record.username,
      folder_id: record.folderId || null,
      suite_id: record.suiteId || null,
      ac_id: record.acId ?? null,
      test_case_id: record.testCaseId ?? null,
      test_suite: record.testSuite,
      target_url: record.targetUrl,
      status: record.status,
      generated_code: record.generatedCode,
      resolved_steps: record.resolvedSteps,
      raw_dsl: record.rawDsl || null
    })
    .select()
    .single();

  if (error || !data) {
    console.error('Failed to add history record:', error);
    throw new Error('Failed to save history record');
  }

  invalidateUserWorkspaceCache(record.userId);
  return rowToFlowHistory(data);
}

export async function getUserHistory(userId: string): Promise<FlowHistory[]> {
  const { data, error } = await supabase
    .from('flow_history')
    .select('*')
    .eq('user_id', userId)
    .order('timestamp', { ascending: false });

  if (error) {
    console.error('Failed to fetch user history:', error);
    return [];
  }

  return (data || []).map(rowToFlowHistory);
}

/**
 * Lightweight summary for the Flow History list view. Selects only the columns
 * the list needs, omitting the heavy fields (generated_code, raw_dsl,
 * resolved_steps, run_logs) that can be hundreds of KB per row. Detail views
 * still use getHistoryById to fetch the full record on demand.
 */
export interface FlowHistorySummary {
  id: string;
  folderId: string | null;
  suiteId: string | null;
  acId: string | null;
  testCaseId: string | null;
  timestamp: string;
  testSuite: string;
  targetUrl: string;
  status: FlowHistory['status'];
  durationMs: number | null;
  hasVideo: boolean;
}

export async function getUserHistorySummaries(userId: string): Promise<FlowHistorySummary[]> {
  const { data, error } = await supabase
    .from('flow_history')
    .select('id, folder_id, suite_id, ac_id, test_case_id, timestamp, test_suite, target_url, status, duration_ms, video_url')
    .eq('user_id', userId)
    .order('timestamp', { ascending: false });

  if (error) {
    console.error('Failed to fetch history summaries:', error);
    return [];
  }

  return (data || []).map((row) => {
    const r = row as {
      id: string; folder_id: string | null; suite_id: string | null;
      ac_id?: string | null; test_case_id?: string | null;
      timestamp: string; test_suite: string; target_url: string;
      status: string; duration_ms: number | null; video_url: string | null;
    };
    return {
      id: r.id,
      folderId: r.folder_id,
      suiteId: r.suite_id,
      acId: r.ac_id ?? null,
      testCaseId: r.test_case_id ?? null,
      timestamp: r.timestamp,
      testSuite: r.test_suite,
      targetUrl: r.target_url,
      status: r.status as FlowHistory['status'],
      durationMs: r.duration_ms,
      hasVideo: !!r.video_url
    };
  });
}

/**
 * Scenario counts per project (folder) for a user, plus the count of scenarios
 * not assigned to any project. One query selecting a single column, instead of
 * fetching the full history for counting.
 */
export async function getScenarioCountsByFolder(
  userId: string
): Promise<{ counts: Record<string, number>; uncategorized: number }> {
  const { data, error } = await supabase
    .from('flow_history')
    .select('folder_id')
    .eq('user_id', userId);

  const counts: Record<string, number> = {};
  let uncategorized = 0;
  if (error) {
    console.error('Failed to count scenarios by folder:', error);
    return { counts, uncategorized };
  }
  for (const row of data || []) {
    const folderId = (row as { folder_id: string | null }).folder_id;
    if (folderId) counts[folderId] = (counts[folderId] || 0) + 1;
    else uncategorized += 1;
  }
  return { counts, uncategorized };
}

/**
 * Scenario counts per suite within a single project, plus the count of
 * scenarios in that project that are not assigned to any suite. One query
 * selecting a single column, scoped to the project.
 */
export async function getScenarioCountsBySuite(
  userId: string,
  projectId: string
): Promise<{ counts: Record<string, number>; uncategorized: number }> {
  const { data, error } = await supabase
    .from('flow_history')
    .select('suite_id')
    .eq('user_id', userId)
    .eq('folder_id', projectId);

  const counts: Record<string, number> = {};
  let uncategorized = 0;
  if (error) {
    console.error('Failed to count scenarios by suite:', error);
    return { counts, uncategorized };
  }
  for (const row of data || []) {
    const suiteId = (row as { suite_id: string | null }).suite_id;
    if (suiteId) counts[suiteId] = (counts[suiteId] || 0) + 1;
    else uncategorized += 1;
  }
  return { counts, uncategorized };
}

/**
 * Fetch the scenario records of one suite that carry runnable code, newest
 * first, for Run Suite (POC). Returns a lightweight shape; the caller collapses
 * to one per scenario name via dedupeLatestByName. Scoped to the owning user.
 */
export async function getRunnableScenariosBySuite(
  userId: string,
  suiteId: string
): Promise<Array<{ id: string; testSuite: string; timestamp: string; generatedCode: string; language?: string; framework?: string; acId?: string | null; testCaseId?: string | null }>> {
  const { data, error } = await supabase
    .from('flow_history')
    .select('id, test_suite, timestamp, generated_code, raw_dsl, ac_id, test_case_id')
    .eq('user_id', userId)
    .eq('suite_id', suiteId)
    .order('timestamp', { ascending: false });

  if (error) {
    console.error('Failed to fetch runnable scenarios by suite:', error);
    return [];
  }
  return (data || []).map((r) => {
    const row = r as {
      id: string; test_suite: string; timestamp: string; generated_code: string | null;
      raw_dsl: Record<string, unknown> | null; ac_id?: string | null; test_case_id?: string | null;
    };
    const dsl = (row.raw_dsl || {}) as { language?: string; framework?: string };
    return {
      id: row.id,
      testSuite: row.test_suite,
      timestamp: row.timestamp,
      generatedCode: row.generated_code || '',
      language: dsl.language,
      framework: dsl.framework,
      acId: row.ac_id ?? null,
      testCaseId: row.test_case_id ?? null
    };
  });
}

export async function getHistoryById(id: string): Promise<FlowHistory | undefined> {
  const { data, error } = await supabase
    .from('flow_history')
    .select('*')
    .eq('id', id)
    .limit(1)
    .single();

  if (error || !data) return undefined;
  return rowToFlowHistory(data);
}

export async function updateHistory(id: string, updates: Partial<FlowHistory>): Promise<FlowHistory | null> {
  const updatePayload: Record<string, unknown> = {};
  if (updates.testSuite !== undefined) updatePayload.test_suite = updates.testSuite;
  if (updates.targetUrl !== undefined) updatePayload.target_url = updates.targetUrl;
  if (updates.status !== undefined) updatePayload.status = updates.status;
  // folderId is nullable: pass null explicitly to move a scenario to uncategorized.
  if ('folderId' in updates) updatePayload.folder_id = updates.folderId ?? null;
  // suiteId is nullable: pass null explicitly to move a scenario out of a suite.
  if ('suiteId' in updates) updatePayload.suite_id = updates.suiteId ?? null;
  // acId and testCaseId are optional nullable traceability fields.
  if ('acId' in updates) updatePayload.ac_id = updates.acId ?? null;
  if ('testCaseId' in updates) updatePayload.test_case_id = updates.testCaseId ?? null;
  if (updates.generatedCode !== undefined) updatePayload.generated_code = updates.generatedCode;
  if (updates.rawDsl !== undefined) updatePayload.raw_dsl = updates.rawDsl;
  if (updates.videoUrl !== undefined) updatePayload.video_url = updates.videoUrl;
  if (updates.runLogs !== undefined) updatePayload.run_logs = updates.runLogs;
  if (updates.durationMs !== undefined) updatePayload.duration_ms = updates.durationMs;

  const { data, error } = await supabase
    .from('flow_history')
    .update(updatePayload)
    .eq('id', id)
    .select()
    .single();

  if (error || !data) {
    console.error('Failed to update history:', error);
    return null;
  }

  const mapped = rowToFlowHistory(data);
  invalidateUserWorkspaceCache(mapped.userId);
  return mapped;
}

export async function deleteHistory(id: string): Promise<boolean> {
  // First get the record to check for video
  const record = await getHistoryById(id);
  if (!record) return false;

  // Clean up associated video if exists (Supabase Storage object and/or legacy local file)
  if (record.videoUrl) {
    try {
      const objectPath = toVideoStoragePath(record.videoUrl);
      if (objectPath) {
        await supabase.storage.from('test-videos').remove([objectPath]);
      }
      // Legacy local-file fallback (older records stored a public-relative path)
      if (!record.videoUrl.includes('/test-videos/') && !record.videoUrl.startsWith('http')) {
        const videoPath = path.join(process.cwd(), 'public', record.videoUrl);
        if (fs.existsSync(videoPath)) {
          fs.unlinkSync(videoPath);
        }
      }
    } catch (err: unknown) {
      console.warn(`Failed to delete video for history ${id}:`, (err as Error).message || err);
    }
  }

  const { error } = await supabase
    .from('flow_history')
    .delete()
    .eq('id', id);

  if (error) {
    console.error('Failed to delete history:', error);
    return false;
  }

  invalidateUserWorkspaceCache(record.userId);
  return true;
}
