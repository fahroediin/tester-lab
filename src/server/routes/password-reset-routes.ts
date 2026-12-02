import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import {
  findUserByEmailAsync,
  setResetToken,
  findUserByResetHash,
  consumeResetToken
} from '../auth-store.js';
import { loadSmtpCreds, loadEmailConfigPublic } from '../email-config-store.js';
import { sendEmail, renderTemplate, hashResetToken, isResetTokenUsable } from '../services/email-service.js';
import { logEvent } from '../lib/event-logger.js';
import { createRateLimiter } from '../../security/rate-limiter.js';
import { resolvePublicBaseUrl } from '../lib/public-url.js';

export const passwordResetRoutes = Router();

const forgotPasswordRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
  keyPrefix: 'auth:forgot-password',
  message: 'Too many password reset requests. Please wait 15 minutes before trying again.'
});

const resetPasswordRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
  keyPrefix: 'auth:reset-password',
  message: 'Too many password reset attempts. Please wait 15 minutes before trying again.'
});

/**
 * POST /api/v1/auth/forgot-password
 * Request a password-reset link. Always returns the same generic message so the
 * response does not reveal whether the email is registered (US-C / AC-C.01/02).
 */
passwordResetRoutes.post('/forgot-password', forgotPasswordRateLimiter, async (req: Request, res: Response) => {
  const generic = 'If the email is registered, a reset link has been sent.';
  try {
    const { email } = req.body || {};
    if (typeof email !== 'string' || !email.trim()) {
      res.status(400).json({ success: false, error: 'Email is required.' });
      return;
    }
    const user = await findUserByEmailAsync(email);
    if (user && user.status === 'approved') {
      const creds = await loadSmtpCreds();
      if (creds) {
        const raw = crypto.randomBytes(32).toString('hex');
        const hash = hashResetToken(raw);
        const expires = new Date(Date.now() + 60 * 60 * 1000).toISOString();
        await setResetToken(user.id, hash, expires);
        const cfg = await loadEmailConfigPublic();
        const url = `${resolvePublicBaseUrl(req)}/reset-password?token=${raw}`;
        const body = renderTemplate(cfg.resetBody, { name: user.username, email: user.email, url });
        const sent = await sendEmail(creds, cfg.smtpFromName, { to: user.email, subject: cfg.resetSubject, body });
        if (!sent.sent) {
          console.error('[Email] Failed to send password reset email:', sent.error);
          logEvent({ action: 'forgot_password_email', user: user.username, result: 'error', msg: sent.error });
        } else {
          logEvent({ action: 'forgot_password_email', user: user.username, result: 'ok' });
        }
      }
    }
    res.json({ success: true, message: generic });
  } catch (err: unknown) {
    console.error('[Auth] forgot-password error:', err);
    logEvent({ action: 'forgot_password', result: 'error', msg: err instanceof Error ? err.message : String(err) });
    res.json({ success: true, message: generic });
  }
});

/**
 * POST /api/v1/auth/reset-password
 * Set a new password using a reset token. Token is matched by hash, single-use,
 * and expires after 60 minutes (US-C / AC-C.03/04/05/06).
 */
passwordResetRoutes.post('/reset-password', resetPasswordRateLimiter, async (req: Request, res: Response) => {
  try {
    const { token, password } = req.body || {};
    if (typeof token !== 'string' || typeof password !== 'string' || !token || !password) {
      res.status(400).json({ success: false, error: 'Token and password are required.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ success: false, error: 'Password must be at least 6 characters long.' });
      return;
    }
    const rec = await findUserByResetHash(hashResetToken(token));
    if (!rec) {
      res.status(400).json({ success: false, error: 'This reset link is invalid. Please request a new one.' });
      return;
    }
    if (rec.used) {
      res.status(400).json({ success: false, error: 'This reset link has already been used. Please request a new one.' });
      return;
    }
    if (!isResetTokenUsable({ expires: rec.expires, used: rec.used })) {
      res.status(400).json({ success: false, error: 'This reset link has expired. Please request a new one.' });
      return;
    }
    await consumeResetToken(rec.id, bcrypt.hashSync(password, 10));
    logEvent({ action: 'reset_password', user: rec.id, result: 'ok' });
    res.json({ success: true, message: 'Your password has been reset. Please log in with your new password.' });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    logEvent({ action: 'reset_password', result: 'error', msg });
    res.status(500).json({ success: false, error: msg || 'Internal Server Error' });
  }
});
