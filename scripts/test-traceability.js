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

  console.log('\n[5] Task 3 Route validation, move reset, & replay inheritance');
  const { storyRoutes, validateStoryInput, validateCriterionInput } = require('../dist/server/routes/story-routes.js');
  const { testRoutes, resolveTraceabilityForReplay, resolveGenerateTraceabilityUpdates } = require('../dist/server/routes/test-routes.js');
  const { historyRoutes, resolveAcOnSuiteMove } = require('../dist/server/routes/history-routes.js');

  ok('storyRoutes router is exported', typeof storyRoutes === 'function');
  ok('testRoutes & historyRoutes routers are exported', typeof testRoutes === 'function' && typeof historyRoutes === 'function');

  const validStory = validateStoryInput({ code: ' US-01 ', title: ' Auth ', narrative: ' As a user ' });
  ok('validateStoryInput trims valid fields',
    validStory.ok === true && validStory.code === 'US-01' && validStory.title === 'Auth' && validStory.narrative === 'As a user');
  ok('validateStoryInput rejects blank title', validateStoryInput({ title: '   ' }).ok === false);
  ok('validateStoryInput rejects >200 char title', validateStoryInput({ title: 'T'.repeat(201) }).ok === false);
  ok('validateStoryInput rejects >40 char code', validateStoryInput({ code: 'C'.repeat(41), title: 'Ok' }).ok === false);

  const validAc = validateCriterionInput({ code: ' AC-01.01 ', description: ' Can sign in ' });
  ok('validateCriterionInput trims valid fields',
    validAc.ok === true && validAc.code === 'AC-01.01' && validAc.description === 'Can sign in');
  ok('validateCriterionInput rejects blank description', validateCriterionInput({ description: '' }).ok === false);
  ok('validateCriterionInput rejects >500 char description', validateCriterionInput({ description: 'D'.repeat(501) }).ok === false);
  ok('validateCriterionInput rejects >40 char code', validateCriterionInput({ code: 'C'.repeat(41), description: 'Ok' }).ok === false);

  // resolveAcOnSuiteMove
  ok('resolveAcOnSuiteMove keeps acId when suiteId unchanged',
    resolveAcOnSuiteMove('suite-1', 'suite-1', 'ac-1') === 'ac-1');
  ok('resolveAcOnSuiteMove clears acId when moving to different suite',
    resolveAcOnSuiteMove('suite-1', 'suite-2', 'ac-1') === null);
  ok('resolveAcOnSuiteMove clears acId when moving out to project level (null)',
    resolveAcOnSuiteMove('suite-1', null, 'ac-1') === null);

  // resolveTraceabilityForReplay
  const inherited = resolveTraceabilityForReplay({
    reqAcId: undefined,
    reqTestCaseId: undefined,
    existingAcId: 'ac-1',
    existingTestCaseId: 'TC-001',
    keepSuiteId: 'suite-1',
    acSuiteId: 'suite-1'
  });
  ok('replay inherits acId & testCaseId when omitted and in same suite',
    inherited.acId === 'ac-1' && inherited.testCaseId === 'TC-001');

  const crossSuiteReplay = resolveTraceabilityForReplay({
    reqAcId: undefined,
    reqTestCaseId: undefined,
    existingAcId: 'ac-1',
    existingTestCaseId: 'TC-001',
    keepSuiteId: 'suite-2',
    acSuiteId: 'suite-1'
  });
  ok('replay drops acId across suites while keeping testCaseId',
    crossSuiteReplay.acId === null && crossSuiteReplay.testCaseId === 'TC-001');

  const clearedReplay = resolveTraceabilityForReplay({
    reqAcId: null,
    reqTestCaseId: '',
    existingAcId: 'ac-1',
    existingTestCaseId: 'TC-001',
    keepSuiteId: 'suite-1',
    acSuiteId: 'suite-1'
  });
  ok('replay explicitly clears acId & testCaseId when passed null/empty',
    clearedReplay.acId === null && clearedReplay.testCaseId === null);

  // resolveGenerateTraceabilityUpdates: undefined fields omitted so legacy callers do not wipe tags
  const omittedGen = resolveGenerateTraceabilityUpdates(undefined, undefined);
  ok('generate preserves existing acId/testCaseId when both omitted',
    !('acId' in omittedGen) && !('testCaseId' in omittedGen));
  const explicitGen = resolveGenerateTraceabilityUpdates('ac-9', '  TC-09  ');
  ok('generate includes normalized acId & testCaseId when provided',
    explicitGen.acId === 'ac-9' && explicitGen.testCaseId === 'TC-09');
  const clearedGen = resolveGenerateTraceabilityUpdates(null, '   ');
  ok('generate clears acId & testCaseId when explicitly null/blank',
    clearedGen.acId === null && clearedGen.testCaseId === null);

  // Verify PATCH /:id/traceability route is registered on historyRoutes
  const hasTraceRoute = (historyRoutes.stack || []).some(
    (layer) => layer.route && layer.route.path === '/:id/traceability' && layer.route.methods && layer.route.methods.patch
  );
  ok('PATCH /:id/traceability route registered on historyRoutes', hasTraceRoute);

  console.log('\nTotal passed: ' + passed);
})();
