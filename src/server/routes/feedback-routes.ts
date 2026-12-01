import path from 'path';
import crypto from 'crypto';
import { Router, Response } from 'express';
import { authenticateJWT, requireApprovedUser } from '../auth-middleware.js';
import type { AuthenticatedRequest } from '../auth-middleware.js';
import { supabase } from '../supabase-client.js';
import { logEvent } from '../lib/event-logger.js';

export interface FeedbackAttachmentUploadResult {
  error: { message?: string } | null;
}

export interface FeedbackInsertEntry {
  id: string;
  type: string;
  details: string;
  attachment: string | null;
}

export interface FeedbackRouteDeps {
  uploadAttachment?: (
    filename: string,
    buffer: Buffer,
    contentType: string
  ) => Promise<FeedbackAttachmentUploadResult>;
  saveFeedback?: (entry: FeedbackInsertEntry) => Promise<FeedbackAttachmentUploadResult>;
}

const ALLOWED_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.bmp']);

/**
 * Create feedback router enforcing authenticated + approved user access.
 */
export function createFeedbackRoutes(deps: FeedbackRouteDeps = {}): Router {
  const router = Router();

  const uploadAttachment = deps.uploadAttachment || (async (filename, buffer, contentType) => {
    const { error } = await supabase.storage
      .from('feedback-attachments')
      .upload(filename, buffer, {
        contentType,
        upsert: false
      });
    return { error };
  });

  const saveFeedback = deps.saveFeedback || (async (entry) => {
    const { error } = await supabase
      .from('feedbacks')
      .insert(entry);
    return { error };
  });

  /**
   * POST /api/v1/feedback
   * Submit user feedback with optional file attachment (stored in Supabase Storage).
   * Requires an authenticated, admin-approved user session.
   */
  router.post('/', authenticateJWT, requireApprovedUser, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const rawType = req.body?.type;
      const rawDetails = req.body?.details;
      const type = typeof rawType === 'string' ? rawType.trim() : '';
      const details = typeof rawDetails === 'string' ? rawDetails.trim() : '';
      const fileBase64 = typeof req.body?.fileBase64 === 'string' ? req.body.fileBase64 : undefined;
      const filename = typeof req.body?.filename === 'string' ? req.body.filename : undefined;

      if (!type || !details) {
        res.status(400).json({ success: false, error: 'Type and details are required' });
        return;
      }

      const feedbackId = crypto.randomUUID();
      let savedFilename: string | null = null;

      if (fileBase64 && filename) {
        // Validate file extension
        const ext = path.extname(filename).toLowerCase();
        if (!ALLOWED_EXTENSIONS.has(ext)) {
          res.status(400).json({ success: false, error: 'Invalid file extension. Only png, jpg, jpeg, bmp are allowed.' });
          return;
        }

        // Decode base64
        const base64Data = fileBase64.replace(/^data:image\/\w+;base64,/, '');
        const buffer = Buffer.from(base64Data, 'base64');

        const maxSize = parseInt(process.env.MAX_FEEDBACK_FILE_SIZE || '5242880', 10);
        if (buffer.length > maxSize) {
          res.status(400).json({ success: false, error: `File size exceeds the limit of ${Math.round(maxSize / 1024 / 1024)}MB` });
          return;
        }

        savedFilename = `${feedbackId}${ext}`;

        const { error: uploadError } = await uploadAttachment(
          savedFilename,
          buffer,
          `image/${ext.replace('.', '')}`
        );

        if (uploadError) {
          console.error('Failed to upload feedback attachment to Supabase Storage:', uploadError);
          res.status(500).json({ success: false, error: 'Failed to upload attachment' });
          return;
        }
      }

      const { error: insertError } = await saveFeedback({
        id: feedbackId,
        type,
        details,
        attachment: savedFilename
      });

      if (insertError) {
        console.error('Failed to save feedback to Supabase:', insertError);
        res.status(500).json({ success: false, error: 'Failed to save feedback' });
        return;
      }

      logEvent({
        action: 'feedback_submit',
        user: req.user?.username,
        result: 'ok',
        format: type
      });

      res.json({ success: true, message: 'Feedback submitted successfully' });
    } catch (err: unknown) {
      const error = err as Error;
      console.error('Feedback API Error:', error);
      res.status(500).json({ success: false, error: error.message || 'Server error' });
    }
  });

  return router;
}

export const feedbackRoutes = createFeedbackRoutes();
