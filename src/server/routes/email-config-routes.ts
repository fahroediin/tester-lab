import { Router, Response } from 'express';
import { authenticateJWT, requireAdmin } from '../auth-middleware.js';
import type { AuthenticatedRequest } from '../auth-middleware.js';
import { loadEmailConfigPublic, saveEmailConfig } from '../email-config-store.js';
import { testConnection, type SmtpCreds } from '../services/email-service.js';
import { addLog } from '../activity-log-store.js';
import { logEvent } from '../lib/event-logger.js';

export const emailConfigRoutes = Router();

/** GET /api/v1/email-config — current config without the SMTP password (US-B / AC-B.02). */
emailConfigRoutes.get('/', authenticateJWT, requireAdmin, async (_req: AuthenticatedRequest, res: Response) => {
  try {
    res.json({ success: true, data: await loadEmailConfigPublic() });
  } catch (err: unknown) {
    res.status(500).json({ success: false, error: (err as Error).message });
  }
});

/** POST /api/v1/email-config — save SMTP + templates (US-B / AC-B.01/03/06/07). */
emailConfigRoutes.post('/', authenticateJWT, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const b = req.body || {};
    if (!b.smtpHost || !b.smtpUser) {
      res.status(400).json({ success: false, error: 'SMTP Host and SMTP User are required.' });
      return;
    }
    await saveEmailConfig({
      smtpHost: b.smtpHost,
      smtpPort: parseInt(b.smtpPort, 10) || 587,
      smtpUser: b.smtpUser,
      smtpPass: b.smtpPass,
      smtpFromName: b.smtpFromName || 'Tester Lab',
      approveSubject: b.approveSubject || '',
      approveBody: b.approveBody || '',
      rejectSubject: b.rejectSubject || '',
      rejectBody: b.rejectBody || '',
      resetSubject: b.resetSubject || '',
      resetBody: b.resetBody || ''
    });
    await addLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'Update Email Config',
      details: `Updated SMTP config (${b.smtpHost}:${parseInt(b.smtpPort, 10) || 587})`
    });
    logEvent({ action: 'email_config_update', user: req.user?.username, result: 'ok', host: String(b.smtpHost) });
    res.json({ success: true, message: 'Email configuration saved successfully.' });
  } catch (err: unknown) {
    logEvent({ action: 'email_config_update', user: req.user?.username, result: 'error', msg: (err as Error).message });
    res.status(500).json({ success: false, error: (err as Error).message });
  }
});

/** POST /api/v1/email-config/test — verify SMTP connectivity (US-B / AC-B.04/05). */
emailConfigRoutes.post('/test', authenticateJWT, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  const b = req.body || {};
  const creds: SmtpCreds = {
    host: b.smtpHost,
    port: parseInt(b.smtpPort, 10) || 587,
    user: b.smtpUser,
    pass: b.smtpPass
  };
  const r = await testConnection(creds);
  logEvent({ action: 'email_config_test', user: req.user?.username, result: r.ok ? 'ok' : 'error', msg: r.error });
  if (r.ok) {
    res.json({ success: true, message: 'SMTP connection successful.' });
  } else {
    res.status(400).json({ success: false, error: `SMTP connection failed: ${r.error || 'could not connect to host.'}` });
  }
});
