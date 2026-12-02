/*
 * Unit and integration tests for optional Suite User Story, Acceptance Criteria,
 * Test Case ID, and hierarchical Run Suite reporting.
 * Run: node scripts/test-traceability.js
 */
'use strict';
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'http://localhost';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'dummy';

const assert = require('assert');

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, 'FAILED: ' + name);
  passed++;
  console.log('  ✓ ' + name);
}

(async () => {
  console.log('\n[1] Story Store exports & pure traceability helpers');
  const storyStore = require('../dist/server/story-store.js');
  ok('story-store exports normalizeOptionalTag', typeof storyStore.normalizeOptionalTag === 'function');
  ok('story-store exports findActiveAcConflict', typeof storyStore.findActiveAcConflict === 'function');
  ok('story-store exports buildSuiteExecutionPlan', typeof storyStore.buildSuiteExecutionPlan === 'function');
  ok('story-store exports getStoryTreeBySuiteId', typeof storyStore.getStoryTreeBySuiteId === 'function');
  ok('story-store exports createStory', typeof storyStore.createStory === 'function');
  ok('story-store exports createCriterion', typeof storyStore.createCriterion === 'function');
  ok('story-store exports getCriterionWithSuite', typeof storyStore.getCriterionWithSuite === 'function');

  console.log('\n[2] normalizeOptionalTag');
  ok('trims valid tag', storyStore.normalizeOptionalTag('  TC-001  ') === 'TC-001');
  ok('blank becomes null', storyStore.normalizeOptionalTag('   ') === null);
  ok('null/undefined becomes null', storyStore.normalizeOptionalTag(null) === null && storyStore.normalizeOptionalTag(undefined) === null);
  ok('enforces default max length 64', storyStore.normalizeOptionalTag('X'.repeat(90)).length === 64);

  console.log('\n[3] findActiveAcConflict (1 AC = max 1 active scenario)');
  const activeScenarios = [
    { id: '1', testSuite: 'Login Valid', acId: 'ac-1' },
    { id: '2', testSuite: 'Smoke No AC', acId: null },
    { id: '3', testSuite: 'Reset Pass', acId: 'ac-2' }
  ];
  const conflict = storyStore.findActiveAcConflict(activeScenarios, 'ac-1', 'Register Baru');
  ok('detects conflict when AC used by different scenario', !!conflict && conflict.testSuite === 'Login Valid');
  ok('allows re-generating same scenario identity (case/trim insensitive)',
    storyStore.findActiveAcConflict(activeScenarios, 'ac-1', '  login valid ') === null);
  ok('allows unlinked acId null/empty across multiple scenarios',
    storyStore.findActiveAcConflict(activeScenarios, null, 'Another Unlinked') === null);
  ok('allows free AC not yet used',
    storyStore.findActiveAcConflict(activeScenarios, 'ac-free', 'Any Scenario') === null);

  console.log('\n[4] buildSuiteExecutionPlan (Story -> AC ordering + fallback)');
  const scA = { id: 'sc-a', testSuite: 'Unlinked B', acId: null };
  const scB = { id: 'sc-b', testSuite: 'Verify Forgot', acId: 'ac-21' };
  const scC = { id: 'sc-c', testSuite: 'Login Valid', acId: 'ac-11' };
  const scD = { id: 'sc-d', testSuite: 'Unlinked A', acId: null };
  const legacyOrder = { 'Unlinked A': 0, 'Unlinked B': 1, 'Verify Forgot': 2, 'Login Valid': 3 };

  const flatPlan = storyStore.buildSuiteExecutionPlan([scA, scB, scC, scD], [], legacyOrder);
  ok('without stories keeps legacy scenario_order',
    flatPlan.orderedScenarios.map(s => s.id).join(',') === 'sc-d,sc-a,sc-b,sc-c');
  ok('without stories returns empty storyGroups', flatPlan.storyGroups.length === 0);

  const stories = [
    {
      id: 'st-2',
      suiteId: 'suite-1',
      code: 'US-02',
      title: 'Recovery Password',
      narrative: '',
      sortOrder: 2,
      createdAt: '2026-12-01T00:00:00Z',
      criteria: [
        { id: 'ac-21', userStoryId: 'st-2', code: 'AC-02.01', description: 'Send reset link', sortOrder: 0, createdAt: '2026-12-01T00:00:00Z' }
      ]
    },
    {
      id: 'st-1',
      suiteId: 'suite-1',
      code: 'US-01',
      title: 'Authentication',
      narrative: '',
      sortOrder: 0,
      createdAt: '2026-12-01T00:00:00Z',
      criteria: [
        { id: 'ac-12', userStoryId: 'st-1', code: 'AC-01.02', description: 'Locked after 5 tries', sortOrder: 2, createdAt: '2026-12-01T00:00:00Z' },
        { id: 'ac-11', userStoryId: 'st-1', code: 'AC-01.01', description: 'Valid login succeeds', sortOrder: 0, createdAt: '2026-12-01T00:00:00Z' }
      ]
    }
  ];

  const hierarchicalPlan = storyStore.buildSuiteExecutionPlan([scA, scB, scC, scD], stories, legacyOrder);
  ok('orders linked scenarios by story.sortOrder -> criterion.sortOrder, then unlinked by legacyOrder',
    hierarchicalPlan.orderedScenarios.map(s => s.id).join(',') === 'sc-c,sc-b,sc-d,sc-a');
  ok('builds storyGroups respecting sortOrder and recording missing scenario as null',
    hierarchicalPlan.storyGroups.length === 2 &&
    hierarchicalPlan.storyGroups[0].storyId === 'st-1' &&
    hierarchicalPlan.storyGroups[0].criteria[0].acId === 'ac-11' &&
    hierarchicalPlan.storyGroups[0].criteria[0].scenarioName === 'Login Valid' &&
    hierarchicalPlan.storyGroups[0].criteria[1].acId === 'ac-12' &&
    hierarchicalPlan.storyGroups[0].criteria[1].scenarioName === null);
  ok('populates scenarioMetaById only for linked scenarios',
    hierarchicalPlan.scenarioMetaById.get('sc-c').acCode === 'AC-01.01' &&
    hierarchicalPlan.scenarioMetaById.get('sc-c').storyTitle === 'Authentication' &&
    !hierarchicalPlan.scenarioMetaById.has('sc-a'));

  console.log('\nTotal passed: ' + passed);
})();
