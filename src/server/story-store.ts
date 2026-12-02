/*
 * tester-lab - User Story & Acceptance Criteria store + pure traceability helpers
 * Optional BA traceability layer inside a Suite:
 *   Suite -> User Story -> Acceptance Criteria -> Scenario (max 1 active scenario per AC)
 *
 * SPDX-License-Identifier: LicenseRef-Proprietary-Commercial
 */
import { supabase } from './supabase-client.js';
import { suiteStoriesBySuiteCache, invalidateSuiteStoriesCache } from './lib/auth-cache.js';

export interface UserStory {
  id: string;
  suiteId: string;
  code: string;
  title: string;
  narrative: string;
  sortOrder: number;
  createdAt: string;
}

export interface AcceptanceCriterion {
  id: string;
  userStoryId: string;
  code: string;
  description: string;
  sortOrder: number;
  createdAt: string;
}

export interface SuiteStoryNode extends UserStory {
  criteria: AcceptanceCriterion[];
}

export interface StoryRunCriterionSnapshot {
  acId: string;
  acCode: string;
  acDescription: string;
  scenarioName: string | null;
}

export interface StoryRunGroup {
  storyId: string;
  storyCode: string;
  storyTitle: string;
  criteria: StoryRunCriterionSnapshot[];
}

export interface ScenarioTraceabilityMeta {
  storyId: string;
  storyCode: string;
  storyTitle: string;
  acId: string;
  acCode: string;
  acDescription: string;
}

interface UserStoryRow {
  id: string;
  suite_id: string;
  code: string | null;
  title: string;
  narrative: string | null;
  sort_order: number | null;
  created_at: string;
}

interface AcceptanceCriterionRow {
  id: string;
  user_story_id: string;
  code: string | null;
  description: string;
  sort_order: number | null;
  created_at: string;
}

function rowToStory(row: UserStoryRow): UserStory {
  return {
    id: row.id,
    suiteId: row.suite_id,
    code: row.code || '',
    title: row.title,
    narrative: row.narrative || '',
    sortOrder: typeof row.sort_order === 'number' ? row.sort_order : 0,
    createdAt: row.created_at
  };
}

function rowToCriterion(row: AcceptanceCriterionRow): AcceptanceCriterion {
  return {
    id: row.id,
    userStoryId: row.user_story_id,
    code: row.code || '',
    description: row.description,
    sortOrder: typeof row.sort_order === 'number' ? row.sort_order : 0,
    createdAt: row.created_at
  };
}

function normalizeName(name: string | null | undefined): string {
  return (name || '').trim().toLowerCase();
}

function sortWithLegacyOrderMap<T extends { testSuite: string }>(
  scenarios: T[],
  orderMap: Record<string, number> | null | undefined
): T[] {
  const map = orderMap && typeof orderMap === 'object' ? orderMap : {};
  const inMap: T[] = [];
  const rest: T[] = [];
  for (const s of scenarios) {
    if (s && Object.prototype.hasOwnProperty.call(map, s.testSuite)) inMap.push(s);
    else rest.push(s);
  }
  inMap.sort((a, b) => (map[a.testSuite] ?? 0) - (map[b.testSuite] ?? 0));
  return inMap.concat(rest);
}

/**
 * Normalize an optional short tag (Test Case ID, story/AC code) to trimmed
 * string capped at `maxLen`, or `null` when empty/non-string. Pure.
 */
export function normalizeOptionalTag(raw: unknown, maxLen = 64): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

/**
 * Enforce 1 Acceptance Criterion = max 1 active Scenario in a suite.
 * Returns the conflicting scenario `{ testSuite }` when `targetAcId` is already
 * claimed by a DIFFERENT scenario identity; returns `null` when unlinked (`null`)
 * or when re-generating/updating the same scenario. Pure.
 */
export function findActiveAcConflict(
  activeScenarios: Array<{ testSuite: string; acId?: string | null }>,
  targetAcId: string | null | undefined,
  currentScenarioName?: string
): { testSuite: string } | null {
  if (!targetAcId || !Array.isArray(activeScenarios)) return null;
  const currentNorm = normalizeName(currentScenarioName);
  for (const sc of activeScenarios) {
    if (!sc || sc.acId !== targetAcId) continue;
    if (currentNorm && normalizeName(sc.testSuite) === currentNorm) continue;
    return { testSuite: sc.testSuite };
  }
  return null;
}

/**
 * Build execution order and suite report story grouping.
 * - When `stories` is empty: preserves `legacyOrderMap` order and returns `storyGroups: []`.
 * - When `stories` is non-empty: orders linked scenarios by story.sortOrder ->
 *   criterion.sortOrder, appends unlinked scenarios sorted by `legacyOrderMap`,
 *   and snapshots every AC (including empty ones with `scenarioName: null`). Pure.
 */
export function buildSuiteExecutionPlan<T extends { id: string; testSuite: string; acId?: string | null }>(
  scenarios: T[],
  stories: SuiteStoryNode[],
  legacyOrderMap: Record<string, number>
): {
  orderedScenarios: T[];
  storyGroups: StoryRunGroup[];
  scenarioMetaById: Map<string, ScenarioTraceabilityMeta>;
} {
  const list = Array.isArray(scenarios) ? scenarios : [];
  if (!Array.isArray(stories) || stories.length === 0) {
    return {
      orderedScenarios: sortWithLegacyOrderMap(list, legacyOrderMap),
      storyGroups: [],
      scenarioMetaById: new Map()
    };
  }

  const byAcId = new Map<string, T>();
  for (const s of list) {
    if (s.acId && !byAcId.has(s.acId)) {
      byAcId.set(s.acId, s);
    }
  }

  const sortedStories = stories
    .slice()
    .sort((a, b) => (a.sortOrder - b.sortOrder) || a.createdAt.localeCompare(b.createdAt));

  const linkedOrdered: T[] = [];
  const usedIds = new Set<string>();
  const storyGroups: StoryRunGroup[] = [];
  const scenarioMetaById = new Map<string, ScenarioTraceabilityMeta>();

  for (const story of sortedStories) {
    const sortedCriteria = (Array.isArray(story.criteria) ? story.criteria : [])
      .slice()
      .sort((a, b) => (a.sortOrder - b.sortOrder) || a.createdAt.localeCompare(b.createdAt));

    const criteriaSnapshots: StoryRunCriterionSnapshot[] = [];
    for (const ac of sortedCriteria) {
      const matched = byAcId.get(ac.id);
      criteriaSnapshots.push({
        acId: ac.id,
        acCode: ac.code || '',
        acDescription: ac.description,
        scenarioName: matched ? matched.testSuite : null
      });
      if (matched && !usedIds.has(matched.id)) {
        usedIds.add(matched.id);
        linkedOrdered.push(matched);
        scenarioMetaById.set(matched.id, {
          storyId: story.id,
          storyCode: story.code || '',
          storyTitle: story.title,
          acId: ac.id,
          acCode: ac.code || '',
          acDescription: ac.description
        });
      }
    }

    storyGroups.push({
      storyId: story.id,
      storyCode: story.code || '',
      storyTitle: story.title,
      criteria: criteriaSnapshots
    });
  }

  const unlinked = list.filter((s) => !usedIds.has(s.id));
  const orderedScenarios = linkedOrdered.concat(sortWithLegacyOrderMap(unlinked, legacyOrderMap));

  return { orderedScenarios, storyGroups, scenarioMetaById };
}

export async function getStoriesBySuiteId(suiteId: string): Promise<UserStory[]> {
  if (!suiteId) return [];
  const { data, error } = await supabase
    .from('user_stories')
    .select('*')
    .eq('suite_id', suiteId)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Failed to fetch user stories:', error);
    return [];
  }
  return (data || []).map(rowToStory);
}

function cloneStoryTree(nodes: SuiteStoryNode[]): SuiteStoryNode[] {
  return nodes.map((st) => ({
    ...st,
    criteria: (st.criteria || []).map((c) => ({ ...c }))
  }));
}

function buildCriteriaByStoryMap(rows: AcceptanceCriterionRow[] | null | undefined): Map<string, AcceptanceCriterion[]> {
  const byStory = new Map<string, AcceptanceCriterion[]>();
  for (const row of rows || []) {
    const c = rowToCriterion(row);
    const list = byStory.get(c.userStoryId) || [];
    list.push(c);
    byStory.set(c.userStoryId, list);
  }
  return byStory;
}

export async function getStoryTreesBySuiteIds(suiteIds: string[]): Promise<Record<string, SuiteStoryNode[]>> {
  const uniqueIds = Array.from(new Set(suiteIds.filter(Boolean)));
  const out: Record<string, SuiteStoryNode[]> = {};
  if (uniqueIds.length === 0) return out;

  const missingIds: string[] = [];
  for (const sid of uniqueIds) {
    const cached = suiteStoriesBySuiteCache.get(sid) as SuiteStoryNode[] | undefined;
    if (cached) {
      out[sid] = cloneStoryTree(cached);
    } else {
      out[sid] = [];
      missingIds.push(sid);
    }
  }
  if (missingIds.length === 0) return out;

  const { data: storyRows, error: storyErr } = await supabase
    .from('user_stories')
    .select('*')
    .in('suite_id', missingIds)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });

  if (storyErr) {
    console.error('Failed to fetch user stories batch:', storyErr);
    return out;
  }

  const stories = (storyRows || []).map((r) => rowToStory(r as UserStoryRow));
  let byStory = new Map<string, AcceptanceCriterion[]>();
  if (stories.length > 0) {
    const storyIds = stories.map((s) => s.id);
    const { data: critRows, error: critErr } = await supabase
      .from('acceptance_criteria')
      .select('*')
      .in('user_story_id', storyIds)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });

    if (critErr) {
      console.error('Failed to fetch acceptance criteria batch:', critErr);
    } else {
      byStory = buildCriteriaByStoryMap(critRows as AcceptanceCriterionRow[]);
    }
  }

  const grouped = new Map<string, SuiteStoryNode[]>();
  for (const sid of missingIds) grouped.set(sid, []);
  for (const st of stories) {
    const list = grouped.get(st.suiteId) || [];
    list.push({ ...st, criteria: byStory.get(st.id) || [] });
    grouped.set(st.suiteId, list);
  }

  for (const [sid, tree] of grouped.entries()) {
    suiteStoriesBySuiteCache.set(sid, cloneStoryTree(tree));
    out[sid] = tree;
  }
  return out;
}

export async function getStoryTreeBySuiteId(suiteId: string): Promise<SuiteStoryNode[]> {
  if (!suiteId) return [];
  const batch = await getStoryTreesBySuiteIds([suiteId]);
  return batch[suiteId] || [];
}

export async function getStoryById(storyId: string): Promise<UserStory | undefined> {
  if (!storyId) return undefined;
  const { data, error } = await supabase
    .from('user_stories')
    .select('*')
    .eq('id', storyId)
    .limit(1)
    .single();
  if (error || !data) return undefined;
  return rowToStory(data as UserStoryRow);
}

export async function createStory(
  suiteId: string,
  input: { code?: string; title: string; narrative?: string; sortOrder?: number }
): Promise<UserStory> {
  let sortOrder = input.sortOrder;
  if (typeof sortOrder !== 'number') {
    const existing = await getStoriesBySuiteId(suiteId);
    sortOrder = existing.reduce((max, s) => Math.max(max, s.sortOrder), -1) + 1;
  }

  const { data, error } = await supabase
    .from('user_stories')
    .insert({
      suite_id: suiteId,
      code: (input.code || '').trim(),
      title: input.title.trim(),
      narrative: (input.narrative || '').trim(),
      sort_order: sortOrder
    })
    .select()
    .single();

  if (error || !data) {
    console.error('Failed to create user story:', error);
    throw new Error('Failed to create user story');
  }
  invalidateSuiteStoriesCache(suiteId);
  return rowToStory(data as UserStoryRow);
}

export async function updateStory(
  storyId: string,
  updates: { code?: string; title?: string; narrative?: string; sortOrder?: number }
): Promise<UserStory | null> {
  const payload: Record<string, unknown> = {};
  if (updates.code !== undefined) payload.code = updates.code.trim();
  if (updates.title !== undefined) payload.title = updates.title.trim();
  if (updates.narrative !== undefined) payload.narrative = updates.narrative.trim();
  if (typeof updates.sortOrder === 'number') payload.sort_order = updates.sortOrder;

  const { data, error } = await supabase
    .from('user_stories')
    .update(payload)
    .eq('id', storyId)
    .select()
    .single();

  if (error || !data) {
    console.error('Failed to update user story:', error);
    return null;
  }
  const updated = rowToStory(data as UserStoryRow);
  invalidateSuiteStoriesCache(updated.suiteId);
  return updated;
}

export async function deleteStory(storyId: string): Promise<boolean> {
  const { error } = await supabase.from('user_stories').delete().eq('id', storyId);
  if (error) {
    console.error('Failed to delete user story:', error);
    return false;
  }
  invalidateSuiteStoriesCache();
  return true;
}

export async function getCriterionById(criterionId: string): Promise<AcceptanceCriterion | undefined> {
  if (!criterionId) return undefined;
  const { data, error } = await supabase
    .from('acceptance_criteria')
    .select('*')
    .eq('id', criterionId)
    .limit(1)
    .single();
  if (error || !data) return undefined;
  return rowToCriterion(data as AcceptanceCriterionRow);
}

export async function getCriterionWithSuite(
  criterionId: string
): Promise<{ criterion: AcceptanceCriterion; story: UserStory; suiteId: string } | undefined> {
  const criterion = await getCriterionById(criterionId);
  if (!criterion) return undefined;
  const story = await getStoryById(criterion.userStoryId);
  if (!story) return undefined;
  return { criterion, story, suiteId: story.suiteId };
}

export async function createCriterion(
  storyId: string,
  input: { code?: string; description: string; sortOrder?: number }
): Promise<AcceptanceCriterion> {
  let sortOrder = input.sortOrder;
  if (typeof sortOrder !== 'number') {
    const { data: existingRows } = await supabase
      .from('acceptance_criteria')
      .select('sort_order')
      .eq('user_story_id', storyId);
    const maxSort = (existingRows || []).reduce(
      (max, r) => Math.max(max, typeof (r as { sort_order?: number }).sort_order === 'number' ? (r as { sort_order: number }).sort_order : -1),
      -1
    );
    sortOrder = maxSort + 1;
  }

  const { data, error } = await supabase
    .from('acceptance_criteria')
    .insert({
      user_story_id: storyId,
      code: (input.code || '').trim(),
      description: input.description.trim(),
      sort_order: sortOrder
    })
    .select()
    .single();

  if (error || !data) {
    console.error('Failed to create acceptance criterion:', error);
    throw new Error('Failed to create acceptance criterion');
  }
  const story = await getStoryById(storyId);
  invalidateSuiteStoriesCache(story?.suiteId);
  return rowToCriterion(data as AcceptanceCriterionRow);
}

export async function updateCriterion(
  criterionId: string,
  updates: { code?: string; description?: string; sortOrder?: number }
): Promise<AcceptanceCriterion | null> {
  const payload: Record<string, unknown> = {};
  if (updates.code !== undefined) payload.code = updates.code.trim();
  if (updates.description !== undefined) payload.description = updates.description.trim();
  if (typeof updates.sortOrder === 'number') payload.sort_order = updates.sortOrder;

  const { data, error } = await supabase
    .from('acceptance_criteria')
    .update(payload)
    .eq('id', criterionId)
    .select()
    .single();

  if (error || !data) {
    console.error('Failed to update acceptance criterion:', error);
    return null;
  }
  const updated = rowToCriterion(data as AcceptanceCriterionRow);
  const story = await getStoryById(updated.userStoryId);
  invalidateSuiteStoriesCache(story?.suiteId);
  return updated;
}

export async function deleteCriterion(criterionId: string): Promise<boolean> {
  const { error } = await supabase.from('acceptance_criteria').delete().eq('id', criterionId);
  if (error) {
    console.error('Failed to delete acceptance criterion:', error);
    return false;
  }
  invalidateSuiteStoriesCache();
  return true;
}
