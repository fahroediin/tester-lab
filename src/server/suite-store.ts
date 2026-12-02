/*
 * tester-lab - Suite store
 * Test suites that group test scenarios under a project.
 *
 * SPDX-License-Identifier: LicenseRef-Proprietary-Commercial
 */
import { supabase } from './supabase-client.js';
import { suiteByIdCache, invalidateSuiteCache, invalidateUserWorkspaceCache } from './lib/auth-cache.js';

export interface Suite {
  id: string;
  projectId: string;
  name: string;
  description: string;
  createdAt: string;
  /** US-15: ordered scenario names for Run Suite execution order. */
  scenarioOrder: string[];
}

interface SuiteRow {
  id: string;
  project_id: string;
  name: string;
  description: string | null;
  created_at: string;
  scenario_order: string[] | null;
}

function rowToSuite(row: SuiteRow): Suite {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    description: row.description || '',
    createdAt: row.created_at,
    scenarioOrder: Array.isArray(row.scenario_order) ? row.scenario_order : []
  };
}

/**
 * Save the ordered scenario names for a suite (US-15 re-order). Stored in the
 * suites.scenario_order jsonb column. Returns true on success.
 */
export async function setScenarioOrder(suiteId: string, orderedNames: string[]): Promise<boolean> {
  const names = Array.isArray(orderedNames) ? orderedNames.filter((n) => typeof n === 'string') : [];
  const { error } = await supabase
    .from('suites')
    .update({ scenario_order: names })
    .eq('id', suiteId);
  if (error) {
    console.error('Failed to save scenario order:', error);
    return false;
  }
  invalidateSuiteCache(suiteId);
  return true;
}

/** Read the saved scenario order for a suite as a {name -> index} map. */
export async function getScenarioOrderMap(suiteId: string): Promise<Record<string, number>> {
  const suite = await getSuiteById(suiteId);
  const map: Record<string, number> = {};
  if (suite) suite.scenarioOrder.forEach((name, i) => { map[name] = i; });
  return map;
}

export async function getSuitesByProjectId(projectId: string): Promise<Suite[]> {
  const { data, error } = await supabase
    .from('suites')
    .select('*')
    .eq('project_id', projectId)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Failed to fetch suites:', error);
    return [];
  }
  return (data || []).map(rowToSuite);
}

export async function getSuitesByProjectIds(projectIds: string[]): Promise<Suite[]> {
  const ids = Array.from(new Set(projectIds.filter(Boolean)));
  if (ids.length === 0) return [];
  const { data, error } = await supabase
    .from('suites')
    .select('*')
    .in('project_id', ids)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('Failed to fetch suites batch:', error);
    return [];
  }
  return (data || []).map(rowToSuite);
}

export interface GetSuiteByIdDeps {
  fetchSuite?: (id: string) => Promise<Suite | undefined>;
}

function cloneSuite(suite: Suite): Suite {
  return { ...suite, scenarioOrder: [...suite.scenarioOrder] };
}

export async function getSuiteById(id: string, deps?: GetSuiteByIdDeps): Promise<Suite | undefined> {
  if (!id) return undefined;
  const cached = suiteByIdCache.get(id);
  if (cached) return cloneSuite(cached);

  let suite: Suite | undefined;
  if (deps?.fetchSuite) {
    suite = await deps.fetchSuite(id);
  } else {
    const { data, error } = await supabase
      .from('suites')
      .select('*')
      .eq('id', id)
      .limit(1)
      .single();

    if (!error && data) suite = rowToSuite(data);
  }

  if (suite) {
    suiteByIdCache.set(id, cloneSuite(suite));
    return cloneSuite(suite);
  }
  return undefined;
}

export async function createSuite(projectId: string, name: string, description = ''): Promise<Suite> {
  const { data, error } = await supabase
    .from('suites')
    .insert({ project_id: projectId, name, description })
    .select()
    .single();

  if (error || !data) {
    if ((error as { code?: string })?.code === '23505') {
      throw new Error('DUPLICATE_SUITE');
    }
    console.error('Failed to create suite:', error);
    throw new Error('Failed to create suite');
  }
  invalidateUserWorkspaceCache();
  return rowToSuite(data);
}

export async function updateSuite(
  id: string,
  updates: Partial<Pick<Suite, 'name' | 'description'>>
): Promise<Suite | null> {
  const payload: Record<string, unknown> = {};
  if (updates.name !== undefined) payload.name = updates.name;
  if (updates.description !== undefined) payload.description = updates.description;

  const { data, error } = await supabase
    .from('suites')
    .update(payload)
    .eq('id', id)
    .select()
    .single();

  if (error || !data) {
    if ((error as { code?: string })?.code === '23505') {
      throw new Error('DUPLICATE_SUITE');
    }
    console.error('Failed to update suite:', error);
    return null;
  }
  invalidateSuiteCache(id);
  return rowToSuite(data);
}

/**
 * Delete a suite. Scenarios referencing it will have suite_id set to NULL
 * via ON DELETE SET NULL constraint.
 */
export async function deleteSuite(id: string): Promise<boolean> {
  const { error } = await supabase.from('suites').delete().eq('id', id);
  if (error) {
    console.error('Failed to delete suite:', error);
    return false;
  }
  invalidateSuiteCache(id);
  return true;
}
