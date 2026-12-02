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

  console.log('\n[6] Task 4 Run Suite metadata & hierarchical report HTML/PDF');
  const runSuite = require('../dist/server/services/run-suite-service.js');
  const suiteReport = require('../dist/server/services/suite-report-service.js');

  const metaStart = runSuite.makeStartEvent(
    [{ id: 's-1', testSuite: 'Login Sukses' }],
    {
      projectName: 'Portal BPJS',
      suiteName: 'Suite Auth',
      storyGroups: [{ storyId: 'st-1', storyCode: 'US-01', storyTitle: 'Login', criteria: [] }],
      scenarioMeta: { 's-1': { testCaseId: 'TC-001', acId: 'ac-1', acCode: 'AC-01.01' } }
    }
  );
  ok('makeStartEvent preserves exact { id, name } on each scenarios[] item',
    Object.keys(metaStart.scenarios[0]).sort().join(',') === 'id,name');
  ok('makeStartEvent attaches projectName, suiteName, storyGroups, scenarioMeta when supplied',
    metaStart.projectName === 'Portal BPJS' &&
    metaStart.suiteName === 'Suite Auth' &&
    Array.isArray(metaStart.storyGroups) &&
    metaStart.scenarioMeta['s-1'].testCaseId === 'TC-001');

  const hierReport = suiteReport.buildSuiteReport(
    {
      runBatchId: 'run-1',
      jobStatus: 'PASSED',
      projectName: 'Proj <XSS>',
      storyGroups: [
        {
          storyId: 'st-1',
          storyCode: 'US-01',
          storyTitle: 'Auth <script>bad()</script>',
          criteria: [
            { acId: 'ac-1', acCode: 'AC-01.01', acDescription: 'Valid <img onerror=x>', scenarioName: 'Login OK' },
            { acId: 'ac-2', acCode: 'AC-01.02', acDescription: 'Locked account', scenarioName: null }
          ]
        }
      ],
      results: [
        {
          id: 's-1',
          name: 'Login OK',
          status: 'SUCCESS',
          testCaseId: 'TC-001<x>',
          storyId: 'st-1',
          storyCode: 'US-01',
          storyTitle: 'Auth <script>bad()</script>',
          acId: 'ac-1',
          acCode: 'AC-01.01',
          acDescription: 'Valid <img onerror=x>',
          steps: [{ step: 1, description: 'Click login', status: 'OK' }]
        },
        {
          id: 's-2',
          name: 'Legacy Smoke',
          status: 'SUCCESS',
          steps: []
        }
      ]
    },
    { suiteName: 'Suite Auth', generatedAt: '2026-12-02T10:00:00Z' }
  );

  ok('buildSuiteReport carries projectName and storyGroups',
    hierReport.projectName === 'Proj <XSS>' && Array.isArray(hierReport.storyGroups) && hierReport.storyGroups.length === 1);
  ok('buildSuiteReport keeps testCaseId on scenario item', hierReport.scenarios[0].testCaseId === 'TC-001<x>');

  const hierHtml = suiteReport.renderSuiteReportHtml(hierReport);
  ok('renderSuiteReportHtml shows Project > Suite heading', hierHtml.includes('Proj &lt;XSS&gt;') && hierHtml.includes('Suite Auth'));
  ok('renderSuiteReportHtml renders User Story, AC, and TC ID',
    hierHtml.includes('US-01') && hierHtml.includes('AC-01.01') && hierHtml.includes('TC-001&lt;x&gt;'));
  ok('renderSuiteReportHtml shows Belum ada scenario for unlinked AC', hierHtml.includes('Belum ada scenario'));
  ok('renderSuiteReportHtml shows Tanpa AC section for unlinked scenario',
    hierHtml.includes('Tanpa AC') && hierHtml.includes('Legacy Smoke'));
  ok('renderSuiteReportHtml escapes untrusted HTML in story/AC/project',
    !hierHtml.includes('<script>bad()') && !hierHtml.includes('<img onerror=x>'));

  const legacyReport = suiteReport.buildSuiteReport(
    { runBatchId: 'run-old', jobStatus: 'PASSED', results: [{ id: 's-old', name: 'Old Flow', status: 'SUCCESS', steps: [] }] },
    { suiteName: 'Legacy Suite', generatedAt: '2026-12-01T00:00:00Z' }
  );
  const legacyHtml = suiteReport.renderSuiteReportHtml(legacyReport);
  ok('legacy suite run without storyGroups renders flat without Tanpa AC header',
    legacyHtml.includes('Old Flow') && !legacyHtml.includes('Tanpa AC'));

  console.log('\n[7] Task 5-6 Frontend DOM, hierarchy modal & i18n parity');
  const fs = require('fs');
  const path = require('path');
  const htmlSrc = fs.readFileSync(path.join(process.cwd(), 'public', 'index.html'), 'utf-8');
  const appSrc = fs.readFileSync(path.join(process.cwd(), 'public', 'js', 'app.js'), 'utf-8');

  ok('index.html has optional #testCaseId and #acSelect builder fields',
    htmlSrc.includes('id="testCaseId"') && htmlSrc.includes('id="acSelect"'));
  ok('index.html has storyFormModal, criterionFormModal, editTraceabilityModal',
    htmlSrc.includes('id="storyFormModal"') &&
    htmlSrc.includes('id="criterionFormModal"') &&
    htmlSrc.includes('id="editTraceabilityModal"'));

  const requiredKeys = [
    'lbl_tc_id_opt', 'lbl_ac_opt', 'opt_no_ac', 'opt_no_ac_in_suite',
    'tree_btn_add_story', 'tree_btn_add_ac', 'tree_btn_add_scenario',
    'tree_no_scenario_ac', 'tree_unlinked_group', 'btn_edit_trace',
    'run_status_waiting', 'run_status_running', 'run_unlinked_title'
  ];
  const enSlice = appSrc.slice(appSrc.indexOf('en: {'), appSrc.indexOf('id: {'));
  const idSlice = appSrc.slice(appSrc.indexOf('id: {'), appSrc.indexOf('function t(key'));
  for (const key of requiredKeys) {
    ok('APP_I18N.en & APP_I18N.id both define ' + key,
      enSlice.includes(key + ':') && idSlice.includes(key + ':'));
  }

  console.log('\n[8] Review Fix Pass Regression Checks (TDD RED->GREEN)');
  const { validateStoryPatchInput, validateCriterionPatchInput } = require('../dist/server/routes/story-routes.js');
  ok('validateStoryPatchInput rejects empty {} patch', validateStoryPatchInput({}).ok === false);
  ok('validateStoryPatchInput rejects non-string narrative null', validateStoryPatchInput({ narrative: null }).ok === false);
  ok('validateCriterionPatchInput rejects empty {} patch', validateCriterionPatchInput({}).ok === false);

  const conflictReplay = resolveTraceabilityForReplay({
    reqAcId: undefined,
    reqTestCaseId: undefined,
    existingAcId: 'ac-1',
    existingTestCaseId: 'TC-001',
    keepSuiteId: 'suite-1',
    acSuiteId: 'suite-1',
    hasConflict: true
  });
  ok('replay drops implicit acId when another active scenario claimed AC in suite',
    conflictReplay.acId === null && conflictReplay.testCaseId === 'TC-001');

  const sparseNullHtml = suiteReport.renderSuiteReportHtml({
    suiteName: 'Sparse Suite',
    jobStatus: 'PASSED',
    generatedAt: '2026-12-02T12:00:00Z',
    totals: { total: 0, passed: 0, failed: 0, skipped: 0 },
    storyGroups: [{
      storyId: 'st-null',
      storyCode: '',
      storyTitle: undefined,
      criteria: [{ acId: 'ac-null', acCode: '', acDescription: null, scenarioName: null }]
    }],
    scenarios: []
  });
  ok('renderSuiteReportHtml tolerates null/undefined storyTitle and acDescription without throwing',
    sparseNullHtml.includes('Belum ada scenario'));

  ok('app.js removes duplicate openIds Escape listener (single MODAL_CLOSE_HANDLERS + lightbox)',
    !appSrc.includes('const openIds =') &&
    (appSrc.match(/\.key\s*!==\s*'Escape'|\.key\s*===\s*'Escape'/g) || []).length === 2);
  ok('app.js shares getFilteredHistory() between renderHistoryTable and currentHistoryPageIds',
    appSrc.includes('function getFilteredHistory') &&
    appSrc.slice(appSrc.indexOf('function currentHistoryPageIds')).includes('getFilteredHistory()'));
  ok('app.js partitions unlinked scenario ordering when suite has stories',
    appSrc.includes('function getUnlinkedScenarioPartition'));
  ok('app.js calls resetGeneratedState() in startScenarioFromCriterion and clears h.acId in deleteProjectPrompt',
    appSrc.slice(appSrc.indexOf('async function startScenarioFromCriterion'), appSrc.indexOf('async function loadSuites')).includes('resetGeneratedState()') &&
    appSrc.slice(appSrc.indexOf('window.deleteProjectPrompt'), appSrc.indexOf('window.deleteFolderPrompt')).includes('h.acId = null'));

  console.log('\n[9] Builder Hierarchy UX (Project -> Suite -> User Story -> AC -> Scenario -> TC ID)');
  ok('index.html has #storySelect, #btnNewStory, and #btnNewAc inside Builder',
    htmlSrc.includes('id="storySelect"') &&
    htmlSrc.includes('id="btnNewStory"') &&
    htmlSrc.includes('id="btnNewAc"'));

  const builderSlice = htmlSrc.slice(htmlSrc.indexOf('id="scenarioBuilderCard"'), htmlSrc.indexOf('id="stepList"'));
  const orderIds = [
    'id="folderSelect"',
    'id="suiteSelect"',
    'id="storySelect"',
    'id="acSelect"',
    'id="testSuite"',
    'id="framework"',
    'id="targetUrl"',
    'id="language"',
    'id="testCaseId"',
    'class="steps-header"'
  ];
  const indices = orderIds.map((tok) => builderSlice.indexOf(tok));
  ok('Scenario Builder form follows hierarchy top-to-bottom with testCaseId at bottom before steps',
    indices.every((idx, i) => idx !== -1 && (i === 0 || idx > indices[i - 1])));

  const builderI18nKeys = [
    'lbl_story_opt', 'btn_new_story', 'btn_new_ac',
    'opt_select_suite_first', 'opt_all_stories',
    'opt_no_story_in_suite', 'opt_no_ac_in_story',
    'warn_select_story_first'
  ];
  for (const key of builderI18nKeys) {
    ok('APP_I18N.en & APP_I18N.id both define ' + key,
      enSlice.includes(key + ':') && idSlice.includes(key + ':'));
  }

  ok('app.js defines Builder User Story / AC cascade and quick-create handlers',
    appSrc.includes('function populateStorySelect(') &&
    appSrc.includes('function refreshBuilderTraceabilityControls(') &&
    appSrc.includes('function onStoryChange(') &&
    appSrc.includes('function onAcChange(') &&
    appSrc.includes('openBuilderCreateStoryModal') &&
    appSrc.includes('openBuilderCreateCriterionModal'));

  console.log('\n[10] Flow History Split-Pane Explorer & Log Mode Revamp (Opsi A)');
  const cssSrc = fs.readFileSync(path.join(process.cwd(), 'public', 'css', 'style.css'), 'utf-8');
  const histSlice = htmlSrc.slice(htmlSrc.indexOf('id="tabHistory"'), htmlSrc.indexOf('id="tabApiKeys"'));

  ok('tabHistory contains Split-Pane Explorer & Execution Log switcher controls',
    histSlice.includes('id="btnHistoryViewExplorer"') &&
    histSlice.includes('id="btnHistoryViewTable"') &&
    histSlice.includes('id="historyExplorerPane"') &&
    histSlice.includes('id="folderTree"') &&
    histSlice.includes('id="explorerDetailPane"') &&
    histSlice.includes('id="historyTablePane"') &&
    histSlice.includes('id="historyStatusFilter"') &&
    histSlice.includes('openCreateFolderModal()'));

  ok('tabHistory table widens Action column beyond cramped 140px',
    !histSlice.includes('width: 140px;'));

  ok('style.css defines Split-Pane, Detail Story/AC cards, and preserves folderTree hooks',
    cssSrc.includes('.history-split-pane') &&
    cssSrc.includes('.explorer-detail-pane') &&
    cssSrc.includes('.explorer-story-card') &&
    cssSrc.includes('.explorer-ac-row') &&
    cssSrc.includes('#folderTree .folder-row') &&
    cssSrc.includes('#historySearchInput'));

  const revampI18nKeys = [
    'hist_mode_explorer', 'hist_mode_table', 'hist_hierarchy_guide',
    'hist_back_list', 'hist_status_all', 'hist_overview_title',
    'hist_overview_desc', 'hist_empty_projects', 'hist_add_scenario_btn',
    'hist_suite_legacy_note', 'hist_node_project', 'hist_node_suite'
  ];
  for (const key of revampI18nKeys) {
    ok('APP_I18N.en & APP_I18N.id both define ' + key,
      enSlice.includes(key + ':') && idSlice.includes(key + ':'));
  }

  ok('app.js implements Split-Pane mode toggle, Explorer detail renderer, and scenario builder launch',
    appSrc.includes('function setHistoryViewMode(') &&
    appSrc.includes('function setHistoryStatusFilter(') &&
    appSrc.includes('function renderExplorerDetailPane(') &&
    appSrc.includes('function createScenarioInSuite(') &&
    appSrc.includes('function explorerBackToList(') &&
    appSrc.includes('tree-row-name') &&
    appSrc.includes('tree-row-actions'));

  const vm = require('vm');
  let appJsParses = true;
  try {
    new vm.Script(appSrc);
  } catch (e) {
    appJsParses = false;
  }
  ok('public/js/app.js parses cleanly with zero syntax or redeclaration errors', appJsParses);

  console.log('\n[11] Flow History Details Modal Polish & Button Visibility Checks');
  const btnOutlineBlock = cssSrc.slice(cssSrc.indexOf('.btn-pill-outline,'), cssSrc.indexOf('.btn-pill-outline:hover'));
  const btnPrimaryBlock = cssSrc.slice(cssSrc.indexOf('.btn-primary,\r\n.btn-pill-primary') !== -1 ? cssSrc.indexOf('.btn-primary,\r\n.btn-pill-primary') : cssSrc.indexOf('.btn-primary,\n.btn-pill-primary'), cssSrc.indexOf('.btn-primary:hover'));
  ok('.btn-pill-outline and .btn-primary do not override inline display:none with !important',
    !btnOutlineBlock.includes('display: inline-flex !important') &&
    !btnPrimaryBlock.includes('display: inline-flex !important'));

  const consoleHeaderBlock = cssSrc.slice(cssSrc.indexOf('.console-header {'), cssSrc.indexOf('.console-dots {'));
  ok('.console-header includes gap so dots do not collide with title',
    consoleHeaderBlock.includes('gap:'));

  ok('index.html uses wrapped .hist-detail-grid and .hist-trace-section inside #historyDetailModal',
    htmlSrc.includes('class="hist-detail-grid"') &&
    htmlSrc.includes('class="hist-trace-section"') &&
    htmlSrc.includes('class="hist-trace-list"'));

  ok('app.js renderViewedHistoryTraceability separates badge codes from wrapping .hist-trace-text',
    appSrc.slice(appSrc.indexOf('function renderViewedHistoryTraceability'), appSrc.indexOf('async function viewHistory')).includes('hist-trace-item') &&
    appSrc.slice(appSrc.indexOf('function renderViewedHistoryTraceability'), appSrc.indexOf('async function viewHistory')).includes('hist-trace-text'));

  console.log('\n[12] Dropdown Width Containment, Option Truncation & Preview Checks');
  ok('app.js defines truncateSelectLabel & syncSelectTitle helpers and uses them across dynamic selects',
    appSrc.includes('function truncateSelectLabel(') &&
    appSrc.includes('function syncSelectTitle(') &&
    appSrc.includes('function updateEditTraceAcPreview(') &&
    appSrc.slice(appSrc.indexOf('async function loadFolders'), appSrc.indexOf('async function onProjectChange')).includes('truncateSelectLabel(') &&
    appSrc.slice(appSrc.indexOf('function populateStorySelect'), appSrc.indexOf('function populateAcSelect')).includes('truncateSelectLabel(') &&
    appSrc.slice(appSrc.indexOf('function populateAcSelect'), appSrc.indexOf('function refreshBuilderTraceabilityControls')).includes('truncateSelectLabel(') &&
    appSrc.slice(appSrc.indexOf('async function loadSuites'), appSrc.indexOf('function refreshProjectAndSuitePlaceholders')).includes('truncateSelectLabel(') &&
    appSrc.slice(appSrc.indexOf('function buildMoveOptionsHtml'), appSrc.indexOf('function scenarioRowHtml')).includes('truncateSelectLabel(') &&
    appSrc.slice(appSrc.indexOf('function updateHistoryBulkBar'), appSrc.indexOf('window.handleBulkDelete')).includes('truncateSelectLabel('));

  ok('index.html fixes #exportFormat CSS vars, #historyBulkMoveSelect width, and adds #editTraceAcPreview',
    !htmlSrc.includes('var(--foreground)') &&
    !htmlSrc.includes('var(--border)') &&
    htmlSrc.includes('id="historyBulkMoveSelect"') &&
    htmlSrc.includes('id="editTraceAcPreview"') &&
    htmlSrc.includes('updateEditTraceAcPreview()'));

  ok('style.css adds color-scheme for select menus and text-overflow ellipsis on select',
    cssSrc.includes('color-scheme: light;') &&
    cssSrc.includes('color-scheme: dark;') &&
    cssSrc.includes('text-overflow: ellipsis;') &&
    cssSrc.includes('.trace-select-preview'));

  console.log('\n[13] Empty Traceability Compact Layout, Workspace Batch Endpoint & Client Cache');
  ok('style.css scopes .hist-trace-text flex basis to .hist-trace-item and adds .hist-trace-empty + .is-empty',
    cssSrc.includes('.hist-trace-item .hist-trace-text') &&
    cssSrc.includes('.hist-trace-empty') &&
    cssSrc.includes('.hist-trace-section.is-empty'));

  ok('app.js toggles is-empty on #histTraceabilityRow and renders .hist-trace-empty when unlinked',
    appSrc.slice(appSrc.indexOf('function renderViewedHistoryTraceability'), appSrc.indexOf('async function viewHistory')).includes('hist-trace-empty') &&
    appSrc.slice(appSrc.indexOf('function renderViewedHistoryTraceability'), appSrc.indexOf('async function viewHistory')).includes('is-empty'));

  ok('app.js implements batched /api/v1/history/workspace loader, SWR cache TTL, detail cache, and logout reset',
    appSrc.includes('CLIENT_CACHE_TTL_MS') &&
    appSrc.includes('/api/v1/history/workspace') &&
    appSrc.includes('historyDetailCache') &&
    appSrc.includes('function resetWorkspaceCaches(') &&
    appSrc.slice(appSrc.indexOf('function handleLogout'), appSrc.indexOf('function switchTab')).includes('resetWorkspaceCaches()'));

  ok('index.html Refresh button passes force:true to bypass cache',
    htmlSrc.includes('loadHistory({ force: true })'));

  const batchSuiteStore = require('../dist/server/suite-store.js');
  const batchStoryStore = require('../dist/server/story-store.js');
  const { historyRoutes: batchHistoryRoutes } = require('../dist/server/routes/history-routes.js');
  const getPaths = batchHistoryRoutes.stack
    .filter(layer => layer.route && layer.route.methods && layer.route.methods.get)
    .map(layer => layer.route.path);
  ok('suite-store & story-store export batch helpers and historyRoutes mounts GET /workspace before /:id',
    typeof batchSuiteStore.getSuitesByProjectIds === 'function' &&
    typeof batchStoryStore.getStoryTreesBySuiteIds === 'function' &&
    getPaths.indexOf('/workspace') !== -1 &&
    getPaths.indexOf('/:id') !== -1 &&
    getPaths.indexOf('/workspace') < getPaths.indexOf('/:id'));

  console.log('\nTotal passed: ' + passed);
})();
