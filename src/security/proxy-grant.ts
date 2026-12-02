/*
 * tester-lab - Non-LLM Automated Test Script Generator
 * Copyright (c) 2026 Imam Fahrudin
 *
 * SPDX-License-Identifier: LicenseRef-Proprietary-Commercial
 * Proprietary & Commercial License (All Rights Reserved).
 * See the LICENSE file in the project root for full license text.
 */
import crypto from 'crypto';

export const PROXY_GRANT_COOKIE = '__tl_proxy_grant';
const DEFAULT_GRANT_TTL_MS = 2 * 60 * 60 * 1000;

interface ProxyGrantPayload {
  uid: string;
  origin: string;
  exp: number;
}

/**
 * Create an HMAC-SHA256 signed token binding an authenticated user's recorder
 * session to the verified proxy origin, preventing unauthenticated asset proxy reuse.
 */
export function createProxyGrant(
  userId: string,
  origin: string,
  secret: string,
  ttlMs: number = DEFAULT_GRANT_TTL_MS
): string {
  const payload: ProxyGrantPayload = {
    uid: userId,
    origin,
    exp: Date.now() + ttlMs
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sigB64 = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

/**
 * Verify an HMAC-signed proxy grant token. Returns `{ uid, origin }` or null.
 */
export function verifyProxyGrant(
  token: string | undefined | null,
  secret: string,
  now: number = Date.now()
): { uid: string; origin: string } | null {
  if (!token || typeof token !== 'string' || !secret) return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0 || dotIdx === token.length - 1) return null;

  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  const expectedSig = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');

  const sigBuf = Buffer.from(sigB64, 'utf-8');
  const expectedBuf = Buffer.from(expectedSig, 'utf-8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8')) as Partial<ProxyGrantPayload>;
    if (
      typeof parsed.uid !== 'string' ||
      !parsed.uid ||
      typeof parsed.origin !== 'string' ||
      typeof parsed.exp !== 'number' ||
      now >= parsed.exp
    ) {
      return null;
    }
    const u = new URL(parsed.origin);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return { uid: parsed.uid, origin: u.origin };
  } catch {
    return null;
  }
}
