import { Router, Response } from 'express';
import { authenticateJWT, requireApprovedUser } from '../auth-middleware.js';
import type { AuthenticatedRequest } from '../auth-middleware.js';
import { addLog } from '../activity-log-store.js';
import { sanitizeCode } from '../../security/code-sanitizer.js';
import { globalTestRunnerQueue, globalTestGeneratorQueue, isQueueFullError } from '../queue-manager.js';
import { addHistory, updateHistory, findScenarioByIdentity, getHistoryById, getRunnableScenariosBySuite } from '../flow-history-store.js';
import type { FlowHistory } from '../flow-history-store.js';
import { isRecordOwnerOrAdmin } from '../services/history-edit-service.js';
import { getFolderById } from '../folder-store.js';
import { getSuiteById } from '../suite-store.js';
import { getCriterionWithSuite, findActiveAcConflict, normalizeOptionalTag } from '../story-store.js';
import { dedupeLatestByName } from '../services/run-suite-service.js';
import { TestScriptGenerator } from '../../index.js';
import { DOMExtractor } from '../../crawler/dom-extractor.js';
import { recordApiKeyUsage } from '../api-key-usage-store.js';
import { executePlaywrightTest } from '../services/test-runner-service.js';
import { checkRunnerSupport } from '../../security/runner-guard.js';
import { resolveAndAssertSafeUrl } from '../../security/url-guard.js';
import { isRunnerPrivateNetworkAllowed } from '../../security/runner-sandbox-config.js';
import { logEvent } from '../lib/event-logger.js';

export const testRoutes = Router();

/**
 * Resolve optional traceability updates during POST /generate-script.
 * Omitted (`undefined`) fields are left out so legacy API/CLI callers updating an
 * existing scenario do not accidentally clear previously saved AC or TC ID tags. Pure.
 */
export function resolveGenerateTraceabilityUpdates(
  reqAcId: unknown,
  reqTestCaseId: unknown
): { acId?: string | null; testCaseId?: string | null } {
  const out: { acId?: string | null; testCaseId?: string | null } = {};
  if (reqAcId !== undefined) {
    out.acId = normalizeOptionalTag(reqAcId, 100);
  }
  if (reqTestCaseId !== undefined) {
    out.testCaseId = normalizeOptionalTag(reqTestCaseId, 64);
  }
  return out;
}

/**
 * Resolve traceability tags when re-running a loaded scenario with `saveAsNewHistory: true`.
 * Inherits `existingAcId` (only when it still belongs to `keepSuiteId`) and
 * `existingTestCaseId` unless explicitly overridden or cleared. Pure.
 */
export function resolveTraceabilityForReplay(input: {
  reqAcId?: unknown;
  reqTestCaseId?: unknown;
  existingAcId?: string | null;
  existingTestCaseId?: string | null;
  keepSuiteId?: string;
  acSuiteId?: string | null;
  hasConflict?: boolean;
}): { acId: string | null; testCaseId: string | null } {
  let acId: string | null = null;
  if (input.reqAcId !== undefined) {
    acId = normalizeOptionalTag(input.reqAcId, 100);
  } else if (
    input.existingAcId &&
    input.keepSuiteId &&
    input.acSuiteId === input.keepSuiteId &&
    !input.hasConflict
  ) {
    acId = input.existingAcId;
  }

  const testCaseId = input.reqTestCaseId !== undefined
    ? normalizeOptionalTag(input.reqTestCaseId, 64)
    : normalizeOptionalTag(input.existingTestCaseId, 64);

  return { acId, testCaseId };
}

const generator = new TestScriptGenerator();
const extractor = new DOMExtractor();

/**
 * POST /api/v1/generate-script
 * Generate test script from JSON DSL payload (Requires approved account)
 */
testRoutes.post('/generate-script', authenticateJWT, requireApprovedUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { dsl, dryRun, suiteId } = req.body;
    const folderId = req.body.projectId || req.body.folderId;

    if (req.body.outPath !== undefined) {
      res.status(400).json({
        success: false,
        error: 'The outPath parameter is not permitted on the HTTP API.'
      });
      return;
    }

    if (!dsl) {
      res.status(400).json({
        success: false,
        error: 'Missing required field: dsl'
      });
      return;
    }

    // Projects and Suites are mandatory: a scenario must be generated into a suite within a project the user owns.
    if (!folderId || typeof folderId !== 'string') {
      res.status(400).json({
        success: false,
        error: 'Please select or create a project before generating a script.'
      });
      return;
    }
    const folder = await getFolderById(folderId);
    if (!folder || (folder.userId !== req.user!.id && req.user!.role !== 'admin')) {
      res.status(400).json({
        success: false,
        error: 'Invalid project. Select one of your own projects.'
      });
      return;
    }

    if (!suiteId || typeof suiteId !== 'string') {
      res.status(400).json({
        success: false,
        error: 'Please select or create a suite before generating a script.'
      });
      return;
    }
    const suite = await getSuiteById(suiteId);
    if (!suite || suite.projectId !== folder.id) {
      res.status(400).json({
        success: false,
        error: 'Invalid suite. Select a suite within the chosen project.'
      });
      return;
    }

    if (typeof (dsl as { targetUrl?: unknown }).targetUrl === 'string') {
      const targetCheck = await resolveAndAssertSafeUrl(
        (dsl as { targetUrl: string }).targetUrl,
        { allowPrivateNetwork: isRunnerPrivateNetworkAllowed() }
      );
      if (!targetCheck.ok) {
        res.status(400).json({ success: false, error: `Target URL rejected: ${targetCheck.reason}` });
        return;
      }
    }

    if (req.body.testCaseId !== undefined && req.body.testCaseId !== null) {
      if (typeof req.body.testCaseId !== 'string' || req.body.testCaseId.trim().length > 64) {
        res.status(400).json({ success: false, error: 'Test Case ID must be a string (max 64 characters)' });
        return;
      }
    }
    if (req.body.acId !== undefined && req.body.acId !== null && typeof req.body.acId !== 'string') {
      res.status(400).json({ success: false, error: 'acId must be a string or null' });
      return;
    }

    const traceUpdates = resolveGenerateTraceabilityUpdates(req.body.acId, req.body.testCaseId);
    const scenarioName = (typeof (dsl as { testSuite?: unknown }).testSuite === 'string' && (dsl as { testSuite: string }).testSuite) || 'Unknown Test Suite';
    if (traceUpdates.acId) {
      const critInfo = await getCriterionWithSuite(traceUpdates.acId);
      if (!critInfo || critInfo.suiteId !== suite.id) {
        res.status(400).json({ success: false, error: 'Invalid Acceptance Criterion for the selected suite.' });
        return;
      }
      const suiteScenarios = dedupeLatestByName(await getRunnableScenariosBySuite(req.user!.id, suite.id));
      const conflict = findActiveAcConflict(suiteScenarios, traceUpdates.acId, scenarioName);
      if (conflict) {
        res.status(409).json({
          success: false,
          error: `Acceptance Criterion is already linked to scenario "${conflict.testSuite}".`
        });
        return;
      }
    }

    const result = await globalTestGeneratorQueue.enqueue(async () => {
      return generator.generate(dsl, {
        dryRun: !!dryRun
      });
    });

    if (!result.success) {
      await addLog({
        userId: req.user!.id,
        username: req.user!.username,
        action: 'Generate Script Failed',
        details: 'Failed due to validation or generation errors'
      });
      if (req.apiKey || req.authMethod === 'api_key') {
        await recordApiKeyUsage({
          apiKeyId: req.apiKey?.id,
          keyName: req.apiKey?.name,
          userId: req.user!.id,
          endpoint: 'generate-script',
          status: 'failed',
          details: `Generation failed: ${(result.warnings || []).join('; ')}`
        });
      }
      logEvent({ action: 'generate_script', user: req.user?.username, result: 'error', reason: 'validation_failed' });
      res.status(422).json({
        success: false,
        errors: result.warnings
      });
      return;
    }

    await addLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'Generate Script',
      details: `Generated script for target URL: ${dsl.targetUrl}`
    });
    logEvent({
      action: 'generate_script',
      user: req.user?.username,
      result: 'ok',
      framework: dsl.framework || 'playwright',
      steps: result.resolvedSteps.length,
      dryRun: !!dryRun
    });

    if (req.apiKey || req.authMethod === 'api_key') {
      await recordApiKeyUsage({
        apiKeyId: req.apiKey?.id,
        keyName: req.apiKey?.name,
        userId: req.user!.id,
        endpoint: 'generate-script',
        status: 'generated',
        details: `Generated script for target URL: ${dsl.targetUrl}`
      });
    }

    // Upsert by scenario identity (name + project + suite). Re-generating a
    // scenario with the same name in the same project and suite is an EDIT: it
    // updates that record in place instead of creating a duplicate. The run
    // evidence (video, logs, duration) is left untouched so an edit does not
    // erase the last run's proof. Changing the name (or project/suite) yields a
    // new record, which starts from the current DSL/targetUrl as its basis.
    const existing = await findScenarioByIdentity(req.user!.id, {
      testSuite: scenarioName,
      folderId: folder.id,
      suiteId: suite.id
    });

    let historyRecord;
    if (existing) {
      const updated = await updateHistory(existing.id, {
        testSuite: scenarioName,
        targetUrl: dsl.targetUrl || '',
        status: 'GENERATED',
        generatedCode: result.code,
        resolvedSteps: result.resolvedSteps,
        rawDsl: dsl,
        ...traceUpdates
        // videoUrl / runLogs / durationMs intentionally omitted: keep last run's evidence.
      });
      historyRecord = updated || existing;
    } else {
      historyRecord = await addHistory({
        userId: req.user!.id,
        username: req.user!.username,
        folderId: folder.id,
        suiteId: suite.id,
        acId: traceUpdates.acId ?? null,
        testCaseId: traceUpdates.testCaseId ?? null,
        testSuite: scenarioName,
        targetUrl: dsl.targetUrl || '',
        status: 'GENERATED',
        generatedCode: result.code,
        resolvedSteps: result.resolvedSteps,
        rawDsl: dsl
      });
    }

    res.json({
      success: true,
      historyId: historyRecord.id,
      acId: historyRecord.acId ?? null,
      testCaseId: historyRecord.testCaseId ?? null,
      code: result.code,
      resolvedSteps: result.resolvedSteps,
      warnings: result.warnings,
      logs: result.logs,
      dryRunPassed: result.dryRunPassed,
      dryRunError: result.dryRunError
    });
  } catch (err: unknown) {
    if (isQueueFullError(err)) {
      logEvent({ action: 'generate_script', user: req.user?.username, result: 'error', reason: 'queue_full' });
      res.status(503).json({ success: false, error: (err as Error).message });
      return;
    }
    const error = err as Error;
    logEvent({ action: 'generate_script', user: req.user?.username, result: 'error', msg: error.message });
    res.status(500).json({
      success: false,
      error: error.message || 'Internal Server Error'
    });
  }
});

/**
 * POST /api/v1/inspect-dom
 * Extract interactive candidate DOM elements from target URL (Requires approved account)
 */
testRoutes.post('/inspect-dom', authenticateJWT, requireApprovedUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { url, viewport } = req.body;

    if (!url || typeof url !== 'string') {
      res.status(400).json({
        success: false,
        error: 'Missing required field: url'
      });
      return;
    }

    const urlSafety = await resolveAndAssertSafeUrl(url, {
      allowPrivateNetwork: isRunnerPrivateNetworkAllowed()
    });
    if (!urlSafety.ok) {
      res.status(400).json({
        success: false,
        error: `Target URL rejected: ${urlSafety.reason}`
      });
      return;
    }

    const candidates = await globalTestGeneratorQueue.enqueue(() =>
      extractor.extractCandidates(url, { viewport })
    );
    logEvent({ action: 'inspect_dom', user: req.user?.username, result: 'ok', candidates: candidates.length });

    res.json({
      success: true,
      url,
      candidateCount: candidates.length,
      candidates
    });
  } catch (err: unknown) {
    if (isQueueFullError(err)) {
      logEvent({ action: 'inspect_dom', user: req.user?.username, result: 'error', reason: 'queue_full' });
      res.status(503).json({ success: false, error: (err as Error).message });
      return;
    }
    const error = err as Error;
    logEvent({ action: 'inspect_dom', user: req.user?.username, result: 'error', msg: error.message });
    res.status(500).json({
      success: false,
      error: error.message || 'Internal Server Error'
    });
  }
});

/**
 * POST /api/v1/run-test
 * Directly execute generated Playwright test code with Concurrency Queue
 */
testRoutes.post('/run-test', authenticateJWT, requireApprovedUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { code, mode = 'headless', language = 'typescript', saveAsNewHistory, testSuite, targetUrl, rawDsl, resolvedSteps, suiteId } = req.body;
    const folderId = req.body.projectId || req.body.folderId;
    let { historyId } = req.body;
    const userId = req.user!.id;

    if (!code || typeof code !== 'string') {
      res.status(400).json({
        success: false,
        error: 'Missing required field: code'
      });
      return;
    }

    // AC-14.10 & AC-14.11: Only Playwright test scripts are executed on the server.
    const framework = req.body.framework || (rawDsl && rawDsl.framework);
    const runnerGuard = checkRunnerSupport({ framework, language, code });
    if (!runnerGuard.allowed) {
      await addLog({
        userId: req.user!.id,
        username: req.user!.username,
        action: 'Run Test Rejected',
        details: runnerGuard.reason!
      });
      logEvent({ action: 'run_test', user: req.user?.username, result: 'error', reason: 'unsupported_framework' });
      res.status(400).json({
        success: false,
        error: runnerGuard.reason
      });
      return;
    }

    // Layer 2: Code Content Validation — block dangerous patterns
    const sanitizeResult = sanitizeCode(code);
    if (!sanitizeResult.safe) {
      await addLog({
        userId: req.user!.id,
        username: req.user!.username,
        action: 'Run Test Blocked',
        details: `Code rejected: ${sanitizeResult.violations.join('; ')}`
      });
      logEvent({ action: 'run_test', user: req.user?.username, result: 'error', reason: 'sanitizer_blocked' });
      if (req.apiKey || req.authMethod === 'api_key') {
        await recordApiKeyUsage({
          apiKeyId: req.apiKey?.id,
          keyName: req.apiKey?.name,
          userId: req.user!.id,
          endpoint: 'run-test',
          status: 'failed',
          details: `Code rejected by sanitizer: ${sanitizeResult.violations.join('; ')}`
        });
      }
      res.status(403).json({
        success: false,
        error: 'Submitted code contains blocked patterns that are not allowed for security reasons.',
        violations: sanitizeResult.violations
      });
      return;
    }

    // Verify history record ownership BEFORE checking queue capacity or mutating state
    let loadedSourceHistory: FlowHistory | undefined;
    if (historyId !== undefined && historyId !== null && historyId !== '') {
      if (typeof historyId !== 'string') {
        res.status(400).json({ success: false, error: 'Invalid historyId' });
        return;
      }
      const existingHistory = await getHistoryById(historyId);
      if (!existingHistory) {
        if (!saveAsNewHistory) {
          res.status(404).json({ success: false, error: 'History record not found' });
          return;
        }
      } else {
        if (!isRecordOwnerOrAdmin(existingHistory.userId, req.user!)) {
          res.status(403).json({ success: false, error: 'Unauthorized to modify this history record' });
          return;
        }
        loadedSourceHistory = existingHistory;
      }
    }

    if (req.body.testCaseId !== undefined && req.body.testCaseId !== null) {
      if (typeof req.body.testCaseId !== 'string' || req.body.testCaseId.trim().length > 64) {
        res.status(400).json({ success: false, error: 'Test Case ID must be a string (max 64 characters)' });
        return;
      }
    }
    if (req.body.acId !== undefined && req.body.acId !== null && typeof req.body.acId !== 'string') {
      res.status(400).json({ success: false, error: 'acId must be a string or null' });
      return;
    }

    // Backpressure: if the runner queue is full, reject BEFORE creating or
    // flipping any history record, so a rejected run never strands a record in
    // RUNNING. (A free slot or room in the queue still proceeds normally.)
    if (globalTestRunnerQueue.isFull()) {
      logEvent({ action: 'run_test', user: req.user?.username, result: 'error', reason: 'queue_full' });
      res.status(503).json({
        success: false,
        error: 'Server is busy: the execution queue is full. Please try again shortly.'
      });
      return;
    }

    // Repeated work: when a scenario is re-run from Flow History, save it as a
    // NEW history record instead of overwriting the loaded one.
    if (saveAsNewHistory) {
      // Preserve the original scenario's project/suite when it belongs to this user.
      let keepFolderId: string | undefined;
      let keepSuiteId: string | undefined;
      if (folderId && typeof folderId === 'string') {
        const folder = await getFolderById(folderId);
        if (folder && isRecordOwnerOrAdmin(folder.userId, req.user!)) {
          keepFolderId = folder.id;
        }
      }
      if (suiteId && typeof suiteId === 'string') {
        const suite = await getSuiteById(suiteId);
        if (suite) {
          if (keepFolderId) {
            if (suite.projectId === keepFolderId) keepSuiteId = suite.id;
          } else {
            const suiteFolder = await getFolderById(suite.projectId);
            if (suiteFolder && isRecordOwnerOrAdmin(suiteFolder.userId, req.user!)) {
              keepFolderId = suiteFolder.id;
              keepSuiteId = suite.id;
            }
          }
        }
      }

      const candidateAcId = req.body.acId !== undefined
        ? normalizeOptionalTag(req.body.acId, 100)
        : (loadedSourceHistory?.acId ?? null);
      let acSuiteId: string | null = null;
      if (candidateAcId) {
        const critInfo = await getCriterionWithSuite(candidateAcId);
        acSuiteId = critInfo ? critInfo.suiteId : null;
      }

      if (req.body.acId !== undefined && candidateAcId && (!keepSuiteId || acSuiteId !== keepSuiteId)) {
        res.status(400).json({ success: false, error: 'Invalid Acceptance Criterion for this suite.' });
        return;
      }

      const targetName = (typeof testSuite === 'string' && testSuite) || 'Automated Test Suite';
      let replayConflict: { testSuite: string } | null = null;
      if (candidateAcId && keepSuiteId && acSuiteId === keepSuiteId) {
        const suiteScenarios = dedupeLatestByName(await getRunnableScenariosBySuite(req.user!.id, keepSuiteId));
        replayConflict = findActiveAcConflict(suiteScenarios, candidateAcId, targetName);
        if (req.body.acId !== undefined && replayConflict) {
          res.status(409).json({
            success: false,
            error: `Acceptance Criterion is already linked to scenario "${replayConflict.testSuite}".`
          });
          return;
        }
      }

      const replayTrace = resolveTraceabilityForReplay({
        reqAcId: req.body.acId,
        reqTestCaseId: req.body.testCaseId,
        existingAcId: loadedSourceHistory?.acId ?? null,
        existingTestCaseId: loadedSourceHistory?.testCaseId ?? null,
        keepSuiteId,
        acSuiteId,
        hasConflict: !!replayConflict
      });

      const newRecord = await addHistory({
        userId: req.user!.id,
        username: req.user!.username,
        folderId: keepFolderId,
        suiteId: keepSuiteId,
        acId: replayTrace.acId,
        testCaseId: replayTrace.testCaseId,
        testSuite: (typeof testSuite === 'string' && testSuite) || 'Automated Test Suite',
        targetUrl: (typeof targetUrl === 'string' && targetUrl) || (rawDsl && rawDsl.targetUrl) || '',
        status: 'RUNNING',
        generatedCode: code,
        resolvedSteps: Array.isArray(resolvedSteps) ? resolvedSteps : [],
        rawDsl: rawDsl || undefined
      });
      historyId = newRecord.id;
    } else if (historyId) {
      // Persist the exact code being run so history stays consistent with edits
      // made in the editable code box before running (Option B).
      await updateHistory(historyId, { status: 'RUNNING', generatedCode: code });
    }

    // Enqueue task into Concurrency Manager
    const runResult = await globalTestRunnerQueue.enqueue(async () => {
      const execResult = await executePlaywrightTest({
        code,
        mode,
        language,
        userId
      });

      await addLog({
        userId: req.user!.id,
        username: req.user!.username,
        action: 'Run Test',
        details: `Ran script in ${mode} mode (Status: ${execResult.success ? 'Success' : 'Failed'}, Duration: ${execResult.durationMs}ms)`
      });
      logEvent({
        action: 'run_test',
        user: req.user?.username,
        result: execResult.success ? 'ok' : 'error',
        mode,
        durationMs: execResult.durationMs
      });

      if (req.apiKey || req.authMethod === 'api_key') {
        await recordApiKeyUsage({
          apiKeyId: req.apiKey?.id,
          keyName: req.apiKey?.name,
          userId: req.user!.id,
          endpoint: 'run-test',
          status: execResult.success ? 'success' : 'failed',
          details: `Execution ${execResult.success ? 'Passed' : 'Failed'} (${execResult.durationMs}ms)`
        });
      }

      if (historyId) {
        await updateHistory(historyId, {
          status: execResult.success ? 'SUCCESS' : 'FAILED',
          durationMs: execResult.durationMs,
          runLogs: execResult.logs.trim(),
          ...(execResult.videoStoragePath ? { videoUrl: execResult.videoStoragePath } : {})
        });
      }

      return execResult;
    });

    // Expose the history record id so the client can adopt a newly-created
    // record (repeated-run case) for subsequent runs.
    res.json({ ...runResult, historyId });
  } catch (err: unknown) {
    if (isQueueFullError(err)) {
      logEvent({ action: 'run_test', user: req.user?.username, result: 'error', reason: 'queue_full' });
      res.status(503).json({ success: false, error: (err as Error).message });
      return;
    }
    const error = err as Error;
    logEvent({ action: 'run_test', user: req.user?.username, result: 'error', msg: error.message });
    res.status(500).json({
      success: false,
      error: error.message || 'Internal Server Error'
    });
  }
});
