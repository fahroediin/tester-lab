/*
 * tester-lab - Non-LLM Automated Test Script Generator
 * Copyright (c) 2026 Imam Fahrudin
 *
 * SPDX-License-Identifier: LicenseRef-Proprietary-Commercial
 * Proprietary & Commercial License (All Rights Reserved).
 * See the LICENSE file in the project root for full license text.
 */
import { resolveAndAssertSafeUrl, type ResolveSafetyOptions } from './url-guard.js';

export interface SafeFetchOptions extends ResolveSafetyOptions {
  maxRedirects?: number;
}

export interface SafeFetchResult {
  response: Response;
  finalUrl: string;
}

/**
 * Perform an outbound HTTP(S) fetch with SSRF validation on every redirect hop
 * BEFORE sending the request (redirect: 'manual'), plus post-response URL verification.
 */
export async function fetchSafeWithRedirects(
  targetUrl: string,
  init: RequestInit = {},
  options: SafeFetchOptions = {}
): Promise<SafeFetchResult> {
  const maxRedirects = options.maxRedirects ?? 5;
  let currentUrl = targetUrl;

  for (let hops = 0; hops <= maxRedirects; hops++) {
    const preCheck = await resolveAndAssertSafeUrl(currentUrl, options);
    if (!preCheck.ok) {
      throw new Error(preCheck.reason || 'Blocked unsafe target URL');
    }

    const res = await fetch(currentUrl, { ...init, redirect: 'manual' });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers?.get?.('location');
      if (location) {
        if (hops >= maxRedirects) {
          throw new Error('Too many HTTP redirects');
        }
        try {
          await res.body?.cancel?.();
        } catch {
          /* ignore body cancel failure */
        }
        currentUrl = new URL(location, currentUrl).toString();
        continue;
      }
    }

    const finalUrl = res.url || currentUrl;
    const postCheck = await resolveAndAssertSafeUrl(finalUrl, options);
    if (!postCheck.ok) {
      try {
        await res.body?.cancel?.();
      } catch {
        /* ignore body cancel failure */
      }
      throw new Error(postCheck.reason || 'Blocked unsafe redirect target');
    }

    return { response: res, finalUrl };
  }

  throw new Error('Too many HTTP redirects');
}
