import { Router, Response } from 'express';
import { authenticateJWT, requireApprovedUser } from '../auth-middleware.js';
import type { AuthenticatedRequest } from '../auth-middleware.js';
import { getUserHistorySummaries, getHistoryById, deleteHistory, updateHistory, getRunnableScenariosBySuite } from '../flow-history-store.js';
import type { FlowHistorySummary } from '../flow-history-store.js';
import { getUserProjects, getProjectById } from '../folder-store.js';
import { getSuiteById, getSuitesByProjectIds } from '../suite-store.js';
import { getCriterionWithSuite, getStoryTreesBySuiteIds, findActiveAcConflict, normalizeOptionalTag } from '../story-store.js';
import { userWorkspaceCache } from '../lib/auth-cache.js';
import { dedupeLatestByName } from '../services/run-suite-service.js';
import { signVideoUrl } from '../lib/storage-url.js';
import { validateCodeEdit, resolveSuiteOnProjectMove } from '../services/history-edit-service.js';
import { addLog } from '../activity-log-store.js';
import { logEvent } from '../lib/event-logger.js';

export const historyRoutes = Router();

/**
 * Resolve a scenario's AC link when it moves across suites (or out to project level).
 * Staying in the exact same suite preserves `acId`; moving anywhere else clears it
 * so cross-suite dangling AC references cannot exist. Pure.
 */
export function resolveAcOnSuiteMove(
  currentSuiteId: string | null | undefined,
  targetSuiteId: string | null | undefined,
  currentAcId: string | null | undefined
): string | null {
  if (!currentAcId) return null;
  if ((currentSuiteId ?? null) === (targetSuiteId ?? null) && targetSuiteId) {
    return currentAcId;
  }
  return null;
}

function shapeHistorySummary(h: FlowHistorySummary) {
  return {
    id: h.id,
    folderId: h.folderId || null,
    projectId: h.folderId || null,
    suiteId: h.suiteId || null,
    acId: h.acId || null,
    testCaseId: h.testCaseId || null,
    timestamp: h.timestamp,
    testSuite: h.testSuite,
    targetUrl: h.targetUrl,
    status: h.status,
    durationMs: h.durationMs,
    hasVideo: h.hasVideo
  };
}

/**
 * GET /api/v1/history
 * Get all history records for the current user
 */
historyRoutes.get('/', authenticateJWT, requireApprovedUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    // List view uses a lightweight summary query that omits heavy columns
    // (generated_code, raw_dsl, resolved_steps, run_logs) to keep loading fast.
    const history = await getUserHistorySummaries(userId);

    // Optional filter by project/folder: ?projectId=<id> or ?folderId=<id>
    const projectFilter = typeof req.query.projectId === 'string'
      ? req.query.projectId
      : (typeof req.query.folderId === 'string' ? req.query.folderId : undefined);

    // Optional filter by suite: ?suiteId=<id> or ?suiteId=none
    const suiteFilter = typeof req.query.suiteId === 'string' ? req.query.suiteId : undefined;

    let filtered = history;

    if (projectFilter) {
      filtered = filtered.filter(h => (projectFilter === 'none' ? !h.folderId : h.folderId === projectFilter));
    }

    if (suiteFilter) {
      filtered = filtered.filter(h => (suiteFilter === 'none' ? !h.suiteId : h.suiteId === suiteFilter));
    }

    res.json({ success: true, history: filtered.map(shapeHistorySummary) });
  } catch (err: unknown) {
    const error = err as Error;
    res.status(500).json({ success: false, error: error.message || 'Failed to fetch history' });
  }
});

/**
 * GET /api/v1/history/workspace
 * Single-roundtrip batched loader returning history summaries, projects,
 * per-project suites, and per-suite stories/AC so tab switches avoid N+M calls.
 */
historyRoutes.get('/workspace', authenticateJWT, requireApprovedUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    if (!forceRefresh) {
      const cached = userWorkspaceCache.get(userId);
      if (cached) {
        res.json(cached);
        return;
      }
    }

    const [rawHistory, rawProjects] = await Promise.all([
      getUserHistorySummaries(userId),
      getUserProjects(userId)
    ]);

    const projectCounts: Record<string, number> = {};
    const suiteCounts: Record<string, number> = {};
    let uncategorizedCount = 0;
    for (const h of rawHistory) {
      if (h.folderId) projectCounts[h.folderId] = (projectCounts[h.folderId] || 0) + 1;
      else uncategorizedCount += 1;
      if (h.suiteId) suiteCounts[h.suiteId] = (suiteCounts[h.suiteId] || 0) + 1;
    }

    const projectIds = rawProjects.map((p) => p.id);
    const allSuites = await getSuitesByProjectIds(projectIds);
    const suiteIds = allSuites.map((s) => s.id);
    const storiesBySuite = await getStoryTreesBySuiteIds(suiteIds);

    const projects = rawProjects.map((p) => ({ ...p, scenarioCount: projectCounts[p.id] || 0 }));
    const suitesByProject: Record<string, Array<(typeof allSuites)[number] & { scenarioCount: number }>> = {};
    for (const p of rawProjects) {
      suitesByProject[p.id] = [];
    }
    for (const s of allSuites) {
      const list = suitesByProject[s.projectId] || [];
      list.push({ ...s, scenarioCount: suiteCounts[s.id] || 0 });
      suitesByProject[s.projectId] = list;
    }

    const payload = {
      success: true,
      history: rawHistory.map(shapeHistorySummary),
      projects,
      uncategorizedCount,
      suitesByProject,
      storiesBySuite
    };
    userWorkspaceCache.set(userId, payload);
    res.json(payload);
  } catch (err: unknown) {
    const error = err as Error;
    res.status(500).json({ success: false, error: error.message || 'Failed to fetch workspace data' });
  }
});

/**
 * GET /api/v1/history/:id
 * Get details for a specific history record
 */
historyRoutes.get('/:id', authenticateJWT, requireApprovedUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;

    const record = await getHistoryById(id || '');
    if (!record) {
      res.status(404).json({ success: false, error: 'History record not found' });
      return;
    }

    if (record.userId !== userId && req.user!.role !== 'admin') {
      res.status(403).json({ success: false, error: 'Unauthorized to view this record' });
      return;
    }

    // Re-sign the durable video path into a short-lived playback URL for the client
    const responseRecord = record.videoUrl
      ? { ...record, videoUrl: (await signVideoUrl(record.videoUrl)) || undefined }
      : record;

    res.json({ success: true, data: responseRecord });
  } catch (err: unknown) {
    const error = err as Error;
    res.status(500).json({ success: false, error: error.message || 'Failed to fetch history details' });
  }
});

/**
 * PATCH /api/v1/history/:id/folder or /api/v1/history/:id/project
 * Move a scenario into a different project (or out to uncategorized with folderId=null).
 */
historyRoutes.patch(['/:id/folder', '/:id/project'], authenticateJWT, requireApprovedUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const record = await getHistoryById(req.params.id || '');
    if (!record) {
      res.status(404).json({ success: false, error: 'History record not found' });
      return;
    }
    if (record.userId !== userId && req.user!.role !== 'admin') {
      res.status(403).json({ success: false, error: 'Unauthorized to modify this record' });
      return;
    }

    const folderId = req.body?.projectId !== undefined ? req.body.projectId : req.body?.folderId;
    if (folderId !== null && typeof folderId !== 'string') {
      res.status(400).json({ success: false, error: 'projectId/folderId must be a string or null' });
      return;
    }
    if (folderId) {
      const project = await getProjectById(folderId);
      if (!project || (project.userId !== userId && req.user!.role !== 'admin')) {
        res.status(400).json({ success: false, error: 'Invalid project' });
        return;
      }
    }

    // Moving to the project level always leaves the suite: this endpoint owns
    // the project wrapper, the /suite endpoint owns suite membership. Keeping
    // the old suite when the destination project was unchanged is what made an
    // "Unassigned in <same project>" scenario still run in that suite.
    const suiteId = resolveSuiteOnProjectMove();

    const updated = await updateHistory(record.id, {
      folderId: folderId ?? null,
      suiteId,
      acId: null
    });

    if (!updated) {
      res.status(500).json({ success: false, error: 'Failed to move scenario' });
      return;
    }
    res.json({ success: true, message: 'Scenario moved successfully' });
  } catch (err: unknown) {
    const error = err as Error;
    res.status(500).json({ success: false, error: error.message || 'Failed to move scenario' });
  }
});

/**
 * PATCH /api/v1/history/:id/suite
 * Move a scenario into a different suite (or out to uncategorized in project with suiteId=null).
 */
historyRoutes.patch('/:id/suite', authenticateJWT, requireApprovedUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const record = await getHistoryById(req.params.id || '');
    if (!record) {
      res.status(404).json({ success: false, error: 'History record not found' });
      return;
    }
    if (record.userId !== userId && req.user!.role !== 'admin') {
      res.status(403).json({ success: false, error: 'Unauthorized to modify this record' });
      return;
    }

    const suiteId = req.body?.suiteId;
    if (suiteId !== null && typeof suiteId !== 'string') {
      res.status(400).json({ success: false, error: 'suiteId must be a string or null' });
      return;
    }

    let targetProjectId = record.folderId;
    if (suiteId) {
      const suite = await getSuiteById(suiteId);
      if (!suite) {
        res.status(400).json({ success: false, error: 'Invalid suite' });
        return;
      }
      const project = await getProjectById(suite.projectId);
      if (!project || (project.userId !== userId && req.user!.role !== 'admin')) {
        res.status(400).json({ success: false, error: 'Unauthorized to assign to this suite' });
        return;
      }
      targetProjectId = suite.projectId;
    }

    const nextAcId = resolveAcOnSuiteMove(record.suiteId, suiteId, record.acId);
    const updated = await updateHistory(record.id, {
      suiteId: suiteId ?? null,
      folderId: targetProjectId ?? null,
      ...(nextAcId !== (record.acId ?? null) ? { acId: nextAcId } : {})
    });

    if (!updated) {
      res.status(500).json({ success: false, error: 'Failed to move scenario to suite' });
      return;
    }
    res.json({ success: true, message: 'Scenario suite updated successfully' });
  } catch (err: unknown) {
    const error = err as Error;
    res.status(500).json({ success: false, error: error.message || 'Failed to update scenario suite' });
  }
});

/**
 * PATCH /api/v1/history/:id/code
 * Edit a scenario's generated code in place so Run Suite uses the edited
 * version without regenerating. Overwrites generated_code on the same record
 * (no new history row) and resets status to GENERATED, since a prior run's
 * result no longer reflects the changed script. Any framework may be edited;
 * the code sanitizer runs on the same rules as the run path.
 */
historyRoutes.patch('/:id/code', authenticateJWT, requireApprovedUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const record = await getHistoryById(req.params.id || '');
    if (!record) {
      res.status(404).json({ success: false, error: 'History record not found' });
      return;
    }
    if (record.userId !== userId && req.user!.role !== 'admin') {
      res.status(403).json({ success: false, error: 'Unauthorized to modify this record' });
      return;
    }

    const validation = validateCodeEdit(req.body?.code);
    if (!validation.ok) {
      // A sanitizer hit carries violations; an empty/blank edit does not.
      if (validation.violations) {
        await addLog({
          userId: req.user!.id,
          username: req.user!.username,
          action: 'History Code Edit Blocked',
          details: `Edit rejected: ${validation.violations.join('; ')}`
        });
        res.status(403).json({ success: false, error: validation.reason, violations: validation.violations });
        return;
      }
      res.status(400).json({ success: false, error: validation.reason });
      return;
    }

    const updated = await updateHistory(record.id, {
      generatedCode: validation.code,
      status: 'GENERATED'
    });

    if (!updated) {
      res.status(500).json({ success: false, error: 'Failed to save edited code' });
      return;
    }
    logEvent({ action: 'code_edit', user: req.user?.username, scenario: updated.id });
    res.json({ success: true, message: 'Scenario code updated successfully', data: { id: updated.id, status: updated.status } });
  } catch (err: unknown) {
    const error = err as Error;
    res.status(500).json({ success: false, error: error.message || 'Failed to save edited code' });
  }
});

/**
 * PATCH /api/v1/history/:id/traceability
 * Update optional Test Case ID and/or link/unlink Acceptance Criterion on an existing scenario.
 */
historyRoutes.patch('/:id/traceability', authenticateJWT, requireApprovedUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = req.user!.id;
    const record = await getHistoryById(req.params.id || '');
    if (!record) {
      res.status(404).json({ success: false, error: 'History record not found' });
      return;
    }
    if (record.userId !== userId && req.user!.role !== 'admin') {
      res.status(403).json({ success: false, error: 'Unauthorized to modify this record' });
      return;
    }

    const updates: { acId?: string | null; testCaseId?: string | null } = {};
    if (req.body?.testCaseId !== undefined) {
      if (req.body.testCaseId !== null && typeof req.body.testCaseId !== 'string') {
        res.status(400).json({ success: false, error: 'testCaseId must be a string or null' });
        return;
      }
      if (typeof req.body.testCaseId === 'string' && req.body.testCaseId.trim().length > 64) {
        res.status(400).json({ success: false, error: 'Test Case ID must be 64 characters or fewer' });
        return;
      }
      updates.testCaseId = normalizeOptionalTag(req.body.testCaseId, 64);
    }

    if (req.body?.acId !== undefined) {
      if (req.body.acId !== null && typeof req.body.acId !== 'string') {
        res.status(400).json({ success: false, error: 'acId must be a string or null' });
        return;
      }
      const nextAcId = normalizeOptionalTag(req.body.acId, 100);
      if (nextAcId) {
        if (!record.suiteId) {
          res.status(400).json({ success: false, error: 'Assign this scenario to a suite before linking an Acceptance Criterion.' });
          return;
        }
        const critInfo = await getCriterionWithSuite(nextAcId);
        if (!critInfo || critInfo.suiteId !== record.suiteId) {
          res.status(400).json({ success: false, error: 'Invalid Acceptance Criterion for this suite.' });
          return;
        }
        const suiteScenarios = dedupeLatestByName(await getRunnableScenariosBySuite(record.userId, record.suiteId));
        const conflict = findActiveAcConflict(suiteScenarios, nextAcId, record.testSuite);
        if (conflict) {
          res.status(409).json({
            success: false,
            error: `Acceptance Criterion is already linked to scenario "${conflict.testSuite}".`
          });
          return;
        }
      }
      updates.acId = nextAcId;
    }

    if (Object.keys(updates).length === 0) {
      res.status(400).json({ success: false, error: 'Provide acId and/or testCaseId to update' });
      return;
    }

    const updated = await updateHistory(record.id, updates);
    if (!updated) {
      res.status(500).json({ success: false, error: 'Failed to update scenario traceability' });
      return;
    }

    await addLog({
      userId,
      username: req.user!.username,
      action: 'Update Scenario Traceability',
      details: `Updated scenario "${record.testSuite}" (tc=${updated.testCaseId || '-'}, ac=${updated.acId || '-'})`
    });
    res.json({
      success: true,
      data: {
        id: updated.id,
        acId: updated.acId ?? null,
        testCaseId: updated.testCaseId ?? null
      }
    });
  } catch (err: unknown) {
    const error = err as Error;
    res.status(500).json({ success: false, error: error.message || 'Failed to update traceability' });
  }
});

/**
 * DELETE /api/v1/history/:id
 * Delete a specific history record
 */
historyRoutes.delete('/:id', authenticateJWT, requireApprovedUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.user!.id;

    const record = await getHistoryById(id || '');
    if (!record) {
      res.status(404).json({ success: false, error: 'History record not found' });
      return;
    }

    if (record.userId !== userId && req.user!.role !== 'admin') {
      res.status(403).json({ success: false, error: 'Unauthorized to delete this record' });
      return;
    }

    const deleted = await deleteHistory(record.id);
    if (!deleted) {
      res.status(500).json({ success: false, error: 'Failed to delete record' });
      return;
    }

    await addLog({
      userId,
      username: req.user!.username,
      action: 'Delete Run',
      details: `Deleted run history ${record.id}`
    });

    res.json({ success: true, message: 'History record deleted successfully' });
  } catch (err: unknown) {
    const error = err as Error;
    res.status(500).json({ success: false, error: error.message || 'Failed to delete history' });
  }
});
