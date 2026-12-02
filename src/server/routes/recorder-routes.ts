import crypto from 'crypto';
import { Router, Response, Request } from 'express';
import { authenticateJWT, requireApprovedUser } from '../auth-middleware.js';
import type { AuthenticatedRequest } from '../auth-middleware.js';
import { handleRecorderProxy, handleAssetProxy } from '../services/recorder-proxy-service.js';
import { isRecordOwnerOrAdmin } from '../services/history-edit-service.js';
import { reduceRecorderStep, type RecorderStep } from '../services/recorder-dedupe.js';
import { logEvent } from '../lib/event-logger.js';

export const recorderRoutes = Router();

export interface RecordedStepPayload {
  /** Unique per-action id from the agent, so consumers can drop cross-channel duplicates (AC-09.01). */
  stepId?: string;
  action: string;
  targetLabel: string;
  value?: string;
  description?: string;
}

interface RecordingSession {
  ownerUserId: string;
  writeTokenHash: string;
  steps: RecorderStep[];
  createdAt: number;
  updatedAt: number;
}

// In-memory buffer of owner-bound recorded sessions keyed by sessionId
const recordingSessions = new Map<string, RecordingSession>();

const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;
const MAX_STEPS_PER_SESSION = 1000;
const MAX_SESSIONS = 500;
const MAX_SESSIONS_PER_USER = 10;
const SESSION_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_FIELD_LENGTH = 4096;

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function tokensMatch(rawToken: string, expectedHash: string): boolean {
  const actualBuf = Buffer.from(hashToken(rawToken), 'utf-8');
  const expectedBuf = Buffer.from(expectedHash, 'utf-8');
  return actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function pruneExpiredSessions(now: number = Date.now()): void {
  for (const [id, session] of recordingSessions.entries()) {
    if (now - session.updatedAt > SESSION_TTL_MS) {
      recordingSessions.delete(id);
    }
  }
}

setInterval(() => {
  pruneExpiredSessions();
}, SESSION_TTL_MS).unref();

function clampField(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value.length > MAX_FIELD_LENGTH ? value.slice(0, MAX_FIELD_LENGTH) : value;
}

/**
 * POST /api/v1/recorder/session
 * Create an owner-bound recording session returning a sessionId + writeToken.
 */
recorderRoutes.post('/session', authenticateJWT, requireApprovedUser, (req: AuthenticatedRequest, res: Response) => {
  const now = Date.now();
  pruneExpiredSessions(now);

  if (recordingSessions.size >= MAX_SESSIONS) {
    res.status(429).json({ success: false, error: 'Too many active recording sessions' });
    return;
  }

  let userSessionCount = 0;
  for (const s of recordingSessions.values()) {
    if (s.ownerUserId === req.user!.id) userSessionCount++;
  }
  if (userSessionCount >= MAX_SESSIONS_PER_USER) {
    res.status(429).json({ success: false, error: 'Per-user active recording session limit reached' });
    return;
  }

  const sessionId = crypto.randomBytes(16).toString('hex');
  const writeToken = crypto.randomBytes(24).toString('hex');
  recordingSessions.set(sessionId, {
    ownerUserId: req.user!.id,
    writeTokenHash: hashToken(writeToken),
    steps: [],
    createdAt: now,
    updatedAt: now
  });

  res.status(201).json({ success: true, sessionId, writeToken });
});

/**
 * POST /api/v1/recorder/ingest
 * Cross-origin ingestion endpoint used by the recorder agent (injected script).
 * Requires an active server-issued sessionId + matching writeToken.
 */
recorderRoutes.options('/ingest', (req: Request, res: Response) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Recorder-Token');
  res.sendStatus(200);
});

recorderRoutes.post('/ingest', (req: Request, res: Response) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  const body = (req.body || {}) as { sessionId?: string; writeToken?: string; step?: RecordedStepPayload };
  const sessionId = body.sessionId;
  const headerToken = typeof req.headers['x-recorder-token'] === 'string' ? req.headers['x-recorder-token'] : undefined;
  const writeToken = typeof body.writeToken === 'string' ? body.writeToken : headerToken;
  const step = body.step;

  if (!sessionId || !SESSION_ID_PATTERN.test(sessionId)) {
    res.status(400).json({ success: false, error: 'Invalid or missing sessionId' });
    return;
  }
  if (!writeToken) {
    res.status(401).json({ success: false, error: 'Missing recorder writeToken' });
    return;
  }

  const session = recordingSessions.get(sessionId);
  if (!session || Date.now() - session.updatedAt > SESSION_TTL_MS) {
    if (session) recordingSessions.delete(sessionId);
    res.status(404).json({ success: false, error: 'Recording session not found or expired' });
    return;
  }

  if (!tokensMatch(writeToken, session.writeTokenHash)) {
    res.status(403).json({ success: false, error: 'Invalid recorder writeToken' });
    return;
  }

  if (!step || typeof step.action !== 'string' || !step.action) {
    res.status(400).json({ success: false, error: 'Invalid step payload' });
    return;
  }

  const cleanStep: RecordedStepPayload = {
    stepId: clampField(step.stepId),
    action: step.action.slice(0, 64),
    targetLabel: clampField(step.targetLabel) ?? '',
    value: clampField(step.value),
    description: clampField(step.description)
  };

  if (session.steps.length >= MAX_STEPS_PER_SESSION) {
    res.status(429).json({ success: false, error: 'Recording session step limit reached' });
    return;
  }

  session.steps = reduceRecorderStep(session.steps, cleanStep);
  session.updatedAt = Date.now();

  res.json({ success: true, count: session.steps.length });
});

/**
 * GET /api/v1/recorder/session/:sessionId/steps
 * Poll captured steps for an active recording session (owner or admin only).
 */
recorderRoutes.get('/session/:sessionId/steps', authenticateJWT, requireApprovedUser, (req: AuthenticatedRequest, res: Response) => {
  const sessionId = req.params.sessionId;
  if (!sessionId || !SESSION_ID_PATTERN.test(sessionId)) {
    res.status(400).json({ success: false, error: 'Session ID required' });
    return;
  }
  const session = recordingSessions.get(sessionId);
  if (!session || Date.now() - session.updatedAt > SESSION_TTL_MS) {
    if (session) recordingSessions.delete(sessionId);
    res.status(404).json({ success: false, error: 'Recording session not found' });
    return;
  }
  if (!isRecordOwnerOrAdmin(session.ownerUserId, req.user!)) {
    res.status(403).json({ success: false, error: 'Unauthorized to access this recording session' });
    return;
  }
  res.json({ success: true, steps: session.steps });
});

recorderRoutes.delete('/session/:sessionId', authenticateJWT, requireApprovedUser, (req: AuthenticatedRequest, res: Response) => {
  const sessionId = req.params.sessionId;
  if (!sessionId || !SESSION_ID_PATTERN.test(sessionId)) {
    res.status(400).json({ success: false, error: 'Session ID required' });
    return;
  }
  const session = recordingSessions.get(sessionId);
  if (!session) {
    res.status(404).json({ success: false, error: 'Recording session not found' });
    return;
  }
  if (!isRecordOwnerOrAdmin(session.ownerUserId, req.user!)) {
    res.status(403).json({ success: false, error: 'Unauthorized to delete this recording session' });
    return;
  }
  recordingSessions.delete(sessionId);
  res.json({ success: true });
});

/**
 * GET /api/v1/recorder/proxy
 * Reverse-proxy endpoint to embed target websites inside the Recorder (SSRF-guarded).
 */
recorderRoutes.get('/proxy', authenticateJWT, requireApprovedUser, async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  // Observability (POC): log when a user opens the recorder against a target,
  // and whether the proxy accepted it. Only the initial document request is
  // logged (Sec-Fetch-Dest=document / no referer), not every sub-resource.
  const isInitial = req.headers['sec-fetch-dest'] === 'document' || !req.headers.referer;
  if (isInitial) {
    logEvent({ action: 'recorder_open', user: req.user?.username, target: (req.query.url as string) || '' });
  }
  await handleRecorderProxy(req, res);
});

// Fallback middleware for target application sub-resource assets (chunks, styles, images).
export const proxyAssetMiddleware = handleAssetProxy;
