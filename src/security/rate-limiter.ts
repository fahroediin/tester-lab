import type { Request, Response, NextFunction, RequestHandler } from 'express';

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
  message?: string;
}

interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const activeStores: Array<Map<string, RateLimitBucket>> = [];

function getClientKey(req: Request, keyPrefix: string): string {
  const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
  return `${keyPrefix}:${clientIp}`;
}

/**
 * Create an in-memory fixed-window IP rate limiter middleware for sensitive endpoints.
 */
export function createRateLimiter(options: RateLimiterOptions): RequestHandler {
  const windowMs = Math.max(1000, options.windowMs);
  const maxRequests = Math.max(1, options.maxRequests);
  const message = options.message || 'Too many requests. Please try again later.';
  const buckets = new Map<string, RateLimitBucket>();
  activeStores.push(buckets);

  const cleanupIntervalMs = Math.min(windowMs, 60_000);
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets.entries()) {
      if (bucket.resetAt <= now) {
        buckets.delete(key);
      }
    }
  }, cleanupIntervalMs);
  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const key = getClientKey(req, options.keyPrefix);
    const existing = buckets.get(key);

    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    if (existing.count >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({ success: false, error: message });
      return;
    }

    existing.count += 1;
    next();
  };
}

/**
 * Clear all in-memory rate limit buckets across active limiters (primarily for tests).
 */
export function clearAllRateLimiters(): void {
  for (const store of activeStores) {
    store.clear();
  }
}
