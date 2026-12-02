import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import {
  findUserByUsernameAsync,
  addUser,
  findUserByEmailAsync
} from '../auth-store.js';
import { addLog } from '../activity-log-store.js';
import {
  authenticateJWT,
  requireApprovedUser,
  requireJwtOnly,
  signMediaAccessToken,
  JWT_SECRET
} from '../auth-middleware.js';
import type { AuthenticatedRequest } from '../auth-middleware.js';
import { checkRegistrationConflict } from '../services/registration-service.js';
import { logEvent } from '../lib/event-logger.js';
import { getEffectivePasswordChangedAt } from '../lib/auth-cache.js';
import { createRateLimiter } from '../../security/rate-limiter.js';
import { passwordResetRoutes } from './password-reset-routes.js';

export const authRoutes = Router();

const registerRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 15,
  keyPrefix: 'auth:register',
  message: 'Too many registration requests. Please try again later.'
});

const loginRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 20,
  keyPrefix: 'auth:login',
  message: 'Too many login attempts. Please wait 15 minutes before trying again.'
});

/**
 * POST /api/v1/auth/register
 * Register new user account (defaults to status 'pending' for admin approval)
 */
authRoutes.post('/register', registerRateLimiter, async (req: Request, res: Response) => {
  try {
    const { username, email, password } = req.body || {};

    if (
      typeof username !== 'string' ||
      typeof email !== 'string' ||
      typeof password !== 'string' ||
      !username.trim() ||
      !email.trim() ||
      !password
    ) {
      res.status(400).json({
        success: false,
        error: 'Username, email, and password are required.'
      });
      return;
    }

    if (password.length < 6) {
      res.status(400).json({
        success: false,
        error: 'Password must be at least 6 characters long.'
      });
      return;
    }

    // Reject duplicate username (AC-01.04) or duplicate email (AC-01.12). Both
    // lookups are case-insensitive (ilike), so email matching is case-insensitive
    // too (AC-01.13). The pure guard decides which message to return.
    const [existingUser, existingEmailUser] = await Promise.all([
      findUserByUsernameAsync(username),
      findUserByEmailAsync(email)
    ]);
    const conflict = checkRegistrationConflict({
      existingUsername: !!existingUser,
      existingEmail: !!existingEmailUser
    });
    if (conflict.conflict) {
      res.status(409).json({ success: false, error: conflict.error });
      return;
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    const newUser = await addUser({
      username,
      email,
      passwordHash,
      role: 'user',
      status: 'pending'
    });

    await addLog({
      userId: newUser.id,
      username: newUser.username,
      action: 'Register',
      details: 'Requested new account access (pending approval)'
    });
    logEvent({ action: 'register', user: newUser.username, result: 'ok' });

    res.status(201).json({
      success: true,
      message: 'Registration request submitted successfully. Account is pending admin approval.',
      user: {
        id: newUser.id,
        username: newUser.username,
        email: newUser.email,
        role: newUser.role,
        status: newUser.status
      }
    });
  } catch (err: unknown) {
    const error = err as Error;
    await addLog({
      username: typeof req.body?.username === 'string' ? req.body.username : 'System',
      action: 'Register Failed',
      details: error.message || 'Internal Server Error'
    });
    res.status(500).json({
      success: false,
      error: error.message || 'Internal Server Error'
    });
  }
});

/**
 * POST /api/v1/auth/login
 * Log in with username and password, returns JWT token
 */
authRoutes.post('/login', loginRateLimiter, async (req: Request, res: Response) => {
  try {
    const { username, password } = req.body || {};

    if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
      res.status(400).json({
        success: false,
        error: 'Username and password are required.'
      });
      return;
    }

    const user = await findUserByUsernameAsync(username);
    if (!user) {
      await addLog({
        username: username,
        action: 'Login Failed',
        details: 'Invalid username'
      });
      res.status(401).json({
        success: false,
        error: 'Invalid username or password.'
      });
      return;
    }

    const isMatch = bcrypt.compareSync(password, user.passwordHash);
    if (!isMatch) {
      await addLog({
        userId: user.id,
        username: user.username,
        action: 'Login Failed',
        details: 'Invalid password'
      });
      res.status(401).json({
        success: false,
        error: 'Invalid username or password.'
      });
      return;
    }

    if (user.status === 'pending') {
      await addLog({
        userId: user.id,
        username: user.username,
        action: 'Login Failed',
        details: 'Account is pending approval'
      });
      res.status(403).json({
        success: false,
        error: 'Your account registration is pending admin approval. Please wait for admin confirmation.'
      });
      return;
    }

    if (user.status === 'rejected') {
      await addLog({
        userId: user.id,
        username: user.username,
        action: 'Login Failed',
        details: 'Account was rejected'
      });
      res.status(403).json({
        success: false,
        error: 'Your account registration request was rejected by the admin.'
      });
      return;
    }

    const token = jwt.sign(
      {
        userId: user.id,
        username: user.username,
        role: user.role,
        status: user.status,
        pwdAt: getEffectivePasswordChangedAt(user.id, user.passwordChangedAt) || ''
      },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    await addLog({
      userId: user.id,
      username: user.username,
      action: 'Login Success',
      details: 'User authenticated successfully'
    });
    logEvent({ action: 'login', user: user.username, result: 'ok', role: user.role });

    res.json({
      success: true,
      token,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        role: user.role,
        status: user.status
      }
    });
  } catch (err: unknown) {
    const error = err as Error;
    res.status(500).json({
      success: false,
      error: error.message || 'Internal Server Error'
    });
  }
});

authRoutes.use(passwordResetRoutes);

/**
 * POST /api/v1/auth/media-token
 * Mint a short-lived (5m) scoped token solely for iframe/media query-string auth.
 */
authRoutes.post('/media-token', authenticateJWT, requireApprovedUser, requireJwtOnly, (req: AuthenticatedRequest, res: Response) => {
  const token = signMediaAccessToken(req.user!.id);
  res.json({ success: true, token, expiresInSeconds: 300 });
});

/**
 * GET /api/v1/auth/me
 * Get current authenticated user profile
 */
authRoutes.get('/me', authenticateJWT, (req: AuthenticatedRequest, res: Response) => {
  const user = req.user!;
  res.json({
    success: true,
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
      status: user.status
    }
  });
});
