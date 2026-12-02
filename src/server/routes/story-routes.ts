/*
 * tester-lab - User Story & Acceptance Criteria routes
 * Optional BA hierarchy inside a Suite:
 *   Suite -> User Story -> Acceptance Criteria -> Scenario (max 1 scenario per AC)
 *
 * SPDX-License-Identifier: LicenseRef-Proprietary-Commercial
 */
import { Router, Response } from 'express';
import { authenticateJWT, requireApprovedUser } from '../auth-middleware.js';
import type { AuthenticatedRequest } from '../auth-middleware.js';
import { getSuiteById } from '../suite-store.js';
import { getProjectById } from '../folder-store.js';
import {
  getStoryTreeBySuiteId,
  getStoryById,
  createStory,
  updateStory,
  deleteStory,
  getCriterionById,
  createCriterion,
  updateCriterion,
  deleteCriterion
} from '../story-store.js';
import { invalidateSuiteStoriesCache } from '../lib/auth-cache.js';
import { addLog } from '../activity-log-store.js';

export const storyRoutes = Router();

const MAX_CODE_LEN = 40;
const MAX_TITLE_LEN = 200;
const MAX_NARRATIVE_LEN = 1000;
const MAX_DESC_LEN = 500;

export function validateStoryInput(body: {
  code?: unknown;
  title?: unknown;
  narrative?: unknown;
}): { ok: true; code: string; title: string; narrative: string } | { ok: false; error: string } {
  const code = typeof body?.code === 'string' ? body.code.trim() : '';
  if (code.length > MAX_CODE_LEN) {
    return { ok: false, error: `Story code must be ${MAX_CODE_LEN} characters or fewer` };
  }
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  if (!title || title.length > MAX_TITLE_LEN) {
    return { ok: false, error: `Story title is required (max ${MAX_TITLE_LEN} characters)` };
  }
  const narrative = typeof body?.narrative === 'string'
    ? body.narrative.trim().slice(0, MAX_NARRATIVE_LEN)
    : '';
  return { ok: true, code, title, narrative };
}

export function validateCriterionInput(body: {
  code?: unknown;
  description?: unknown;
}): { ok: true; code: string; description: string } | { ok: false; error: string } {
  const code = typeof body?.code === 'string' ? body.code.trim() : '';
  if (code.length > MAX_CODE_LEN) {
    return { ok: false, error: `Criterion code must be ${MAX_CODE_LEN} characters or fewer` };
  }
  const description = typeof body?.description === 'string' ? body.description.trim() : '';
  if (!description || description.length > MAX_DESC_LEN) {
    return { ok: false, error: `Acceptance criterion description is required (max ${MAX_DESC_LEN} characters)` };
  }
  return { ok: true, code, description };
}

export function validateStoryPatchInput(body: {
  code?: unknown;
  title?: unknown;
  narrative?: unknown;
}): { ok: true; updates: { code?: string; title?: string; narrative?: string } } | { ok: false; error: string } {
  const updates: { code?: string; title?: string; narrative?: string } = {};
  if (body?.code !== undefined) {
    if (typeof body.code !== 'string' || body.code.trim().length > MAX_CODE_LEN) {
      return { ok: false, error: `Story code must be ${MAX_CODE_LEN} characters or fewer` };
    }
    updates.code = body.code.trim();
  }
  if (body?.title !== undefined) {
    const t = typeof body.title === 'string' ? body.title.trim() : '';
    if (!t || t.length > MAX_TITLE_LEN) {
      return { ok: false, error: `Story title is required (max ${MAX_TITLE_LEN} characters)` };
    }
    updates.title = t;
  }
  if (body?.narrative !== undefined) {
    if (typeof body.narrative !== 'string') {
      return { ok: false, error: 'Story narrative must be a string' };
    }
    updates.narrative = body.narrative.trim().slice(0, MAX_NARRATIVE_LEN);
  }
  if (Object.keys(updates).length === 0) {
    return { ok: false, error: 'Provide at least one field to update' };
  }
  return { ok: true, updates };
}

export function validateCriterionPatchInput(body: {
  code?: unknown;
  description?: unknown;
}): { ok: true; updates: { code?: string; description?: string } } | { ok: false; error: string } {
  const updates: { code?: string; description?: string } = {};
  if (body?.code !== undefined) {
    if (typeof body.code !== 'string' || body.code.trim().length > MAX_CODE_LEN) {
      return { ok: false, error: `Criterion code must be ${MAX_CODE_LEN} characters or fewer` };
    }
    updates.code = body.code.trim();
  }
  if (body?.description !== undefined) {
    const desc = typeof body.description === 'string' ? body.description.trim() : '';
    if (!desc || desc.length > MAX_DESC_LEN) {
      return { ok: false, error: `Acceptance criterion description is required (max ${MAX_DESC_LEN} characters)` };
    }
    updates.description = desc;
  }
  if (Object.keys(updates).length === 0) {
    return { ok: false, error: 'Provide at least one field to update' };
  }
  return { ok: true, updates };
}

async function requireOwnedSuite(req: AuthenticatedRequest, res: Response, suiteId: string) {
  const suite = await getSuiteById(suiteId);
  if (!suite) {
    res.status(404).json({ success: false, error: 'Suite not found' });
    return null;
  }
  const project = await getProjectById(suite.projectId);
  if (!project || (project.userId !== req.user!.id && req.user!.role !== 'admin')) {
    res.status(403).json({ success: false, error: 'Unauthorized to access this suite' });
    return null;
  }
  return { suite, project };
}

/**
 * GET /api/v1/suites/:suiteId/stories
 * List User Stories and nested Acceptance Criteria for a suite.
 */
storyRoutes.get('/suites/:suiteId/stories', authenticateJWT, requireApprovedUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const suiteId = typeof req.params.suiteId === 'string' ? req.params.suiteId.trim() : '';
    if (!suiteId) {
      res.status(400).json({ success: false, error: 'suiteId is required' });
      return;
    }
    if (!(await requireOwnedSuite(req, res, suiteId))) return;
    const stories = await getStoryTreeBySuiteId(suiteId);
    res.json({ success: true, stories });
  } catch (err: unknown) {
    const error = err as Error;
    res.status(500).json({ success: false, error: error.message || 'Failed to load user stories' });
  }
});

/**
 * POST /api/v1/suites/:suiteId/stories
 * Create an optional User Story inside a suite.
 */
storyRoutes.post('/suites/:suiteId/stories', authenticateJWT, requireApprovedUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const suiteId = typeof req.params.suiteId === 'string' ? req.params.suiteId.trim() : '';
    if (!suiteId) {
      res.status(400).json({ success: false, error: 'suiteId is required' });
      return;
    }
    const owned = await requireOwnedSuite(req, res, suiteId);
    if (!owned) return;

    const validated = validateStoryInput(req.body || {});
    if (!validated.ok) {
      res.status(400).json({ success: false, error: validated.error });
      return;
    }

    const story = await createStory(suiteId, validated);
    invalidateSuiteStoriesCache(suiteId, req.user!.id);
    await addLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'Create User Story',
      details: `Created user story "${story.title}" in suite "${owned.suite.name}"`
    });
    res.json({ success: true, story });
  } catch (err: unknown) {
    const error = err as Error;
    res.status(500).json({ success: false, error: error.message || 'Failed to create user story' });
  }
});

/**
 * PATCH /api/v1/stories/:id
 */
storyRoutes.patch('/stories/:id', authenticateJWT, requireApprovedUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const story = await getStoryById(req.params.id || '');
    if (!story) {
      res.status(404).json({ success: false, error: 'User story not found' });
      return;
    }
    if (!(await requireOwnedSuite(req, res, story.suiteId))) return;

    const validated = validateStoryPatchInput(req.body || {});
    if (!validated.ok) {
      res.status(400).json({ success: false, error: validated.error });
      return;
    }

    const updated = await updateStory(story.id, validated.updates);
    if (!updated) {
      res.status(500).json({ success: false, error: 'Failed to update user story' });
      return;
    }
    invalidateSuiteStoriesCache(story.suiteId, req.user!.id);
    res.json({ success: true, story: updated });
  } catch (err: unknown) {
    const error = err as Error;
    res.status(500).json({ success: false, error: error.message || 'Failed to update user story' });
  }
});

/**
 * DELETE /api/v1/stories/:id
 */
storyRoutes.delete('/stories/:id', authenticateJWT, requireApprovedUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const story = await getStoryById(req.params.id || '');
    if (!story) {
      res.status(404).json({ success: false, error: 'User story not found' });
      return;
    }
    if (!(await requireOwnedSuite(req, res, story.suiteId))) return;

    const ok = await deleteStory(story.id);
    if (!ok) {
      res.status(500).json({ success: false, error: 'Failed to delete user story' });
      return;
    }
    invalidateSuiteStoriesCache(story.suiteId, req.user!.id);
    await addLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'Delete User Story',
      details: `Deleted user story "${story.title}"`
    });
    res.json({ success: true, message: 'User story deleted successfully' });
  } catch (err: unknown) {
    const error = err as Error;
    res.status(500).json({ success: false, error: error.message || 'Failed to delete user story' });
  }
});

/**
 * POST /api/v1/stories/:storyId/criteria
 */
storyRoutes.post('/stories/:storyId/criteria', authenticateJWT, requireApprovedUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const storyId = typeof req.params.storyId === 'string' ? req.params.storyId.trim() : '';
    const story = await getStoryById(storyId);
    if (!story) {
      res.status(404).json({ success: false, error: 'User story not found' });
      return;
    }
    if (!(await requireOwnedSuite(req, res, story.suiteId))) return;

    const validated = validateCriterionInput(req.body || {});
    if (!validated.ok) {
      res.status(400).json({ success: false, error: validated.error });
      return;
    }

    const criterion = await createCriterion(story.id, validated);
    invalidateSuiteStoriesCache(story.suiteId, req.user!.id);
    await addLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'Create Acceptance Criterion',
      details: `Added AC "${criterion.code || criterion.description}" under "${story.title}"`
    });
    res.json({ success: true, criterion });
  } catch (err: unknown) {
    const error = err as Error;
    res.status(500).json({ success: false, error: error.message || 'Failed to create acceptance criterion' });
  }
});

/**
 * PATCH /api/v1/acceptance-criteria/:id
 */
storyRoutes.patch('/acceptance-criteria/:id', authenticateJWT, requireApprovedUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const criterion = await getCriterionById(req.params.id || '');
    if (!criterion) {
      res.status(404).json({ success: false, error: 'Acceptance criterion not found' });
      return;
    }
    const story = await getStoryById(criterion.userStoryId);
    if (!story) {
      res.status(404).json({ success: false, error: 'User story not found' });
      return;
    }
    if (!(await requireOwnedSuite(req, res, story.suiteId))) return;

    const validated = validateCriterionPatchInput(req.body || {});
    if (!validated.ok) {
      res.status(400).json({ success: false, error: validated.error });
      return;
    }

    const updated = await updateCriterion(criterion.id, validated.updates);
    if (!updated) {
      res.status(500).json({ success: false, error: 'Failed to update acceptance criterion' });
      return;
    }
    invalidateSuiteStoriesCache(story.suiteId, req.user!.id);
    res.json({ success: true, criterion: updated });
  } catch (err: unknown) {
    const error = err as Error;
    res.status(500).json({ success: false, error: error.message || 'Failed to update acceptance criterion' });
  }
});

/**
 * DELETE /api/v1/acceptance-criteria/:id
 */
storyRoutes.delete('/acceptance-criteria/:id', authenticateJWT, requireApprovedUser, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const criterion = await getCriterionById(req.params.id || '');
    if (!criterion) {
      res.status(404).json({ success: false, error: 'Acceptance criterion not found' });
      return;
    }
    const story = await getStoryById(criterion.userStoryId);
    if (!story) {
      res.status(404).json({ success: false, error: 'User story not found' });
      return;
    }
    if (!(await requireOwnedSuite(req, res, story.suiteId))) return;

    const ok = await deleteCriterion(criterion.id);
    if (!ok) {
      res.status(500).json({ success: false, error: 'Failed to delete acceptance criterion' });
      return;
    }
    invalidateSuiteStoriesCache(story.suiteId, req.user!.id);
    await addLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'Delete Acceptance Criterion',
      details: `Deleted AC "${criterion.code || criterion.description}"`
    });
    res.json({ success: true, message: 'Acceptance criterion deleted successfully' });
  } catch (err: unknown) {
    const error = err as Error;
    res.status(500).json({ success: false, error: error.message || 'Failed to delete acceptance criterion' });
  }
});
