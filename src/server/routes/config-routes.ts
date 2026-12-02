import { Router, Request, Response } from 'express';
import { authenticateJWT, requireApprovedUser, requireAdmin } from '../auth-middleware.js';
import type { AuthenticatedRequest } from '../auth-middleware.js';
import { loadConfig, saveConfig } from '../config-store.js';
import { addLog } from '../activity-log-store.js';
import { logEvent } from '../lib/event-logger.js';

export const configRoutes = Router();

/**
 * GET /api/v1/config
 * Get application configuration
 */
configRoutes.get('/', authenticateJWT, requireApprovedUser, async (req: Request, res: Response) => {
  try {
    const config = await loadConfig();
    res.json({
      success: true,
      data: config
    });
  } catch (err: unknown) {
    const error = err as Error;
    res.status(500).json({
      success: false,
      error: error.message || 'Internal Server Error'
    });
  }
});

/**
 * POST /api/v1/config
 * Update application configuration (Admin only)
 */
configRoutes.post('/', authenticateJWT, requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { sampleTestSuite, sampleTargetUrl, sampleSteps } = req.body;

    if (!sampleTestSuite || !sampleTargetUrl || !Array.isArray(sampleSteps)) {
      res.status(400).json({
        success: false,
        error: 'Missing or invalid configuration fields'
      });
      return;
    }

    const newConfig = {
      sampleTestSuite,
      sampleTargetUrl,
      sampleSteps
    };

    await saveConfig(newConfig);
    await addLog({
      userId: req.user!.id,
      username: req.user!.username,
      action: 'Update Config',
      details: `Updated sample configuration (${sampleTestSuite})`
    });
    logEvent({ action: 'app_config_update', user: req.user?.username, result: 'ok' });

    res.json({
      success: true,
      message: 'Configuration saved successfully',
      data: newConfig
    });
  } catch (err: unknown) {
    const error = err as Error;
    res.status(500).json({
      success: false,
      error: error.message || 'Internal Server Error'
    });
  }
});
