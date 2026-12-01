/*
 * tester-lab - Non-LLM Automated Test Script Generator
 * Copyright (c) 2026 Imam Fahrudin
 *
 * SPDX-License-Identifier: LicenseRef-Proprietary-Commercial
 * Proprietary & Commercial License (All Rights Reserved).
 * See the LICENSE file in the project root for full license text.
 */
import { TtlCache } from './ttl-cache.js';
import type { User } from '../auth-store.js';
import type { ApiKeyAuthResult } from '../api-key-store.js';
import type { Project } from '../folder-store.js';
import type { Suite } from '../suite-store.js';

const DEFAULT_AUTH_CACHE_TTL_MS = 45000;

export function getAuthCacheTtlMs(): number {
  const raw = process.env.AUTH_CACHE_TTL_MS;
  if (raw !== undefined) {
    const parsed = parseInt(raw, 10);
    if (!Number.isNaN(parsed) && parsed >= 0) return parsed;
  }
  return DEFAULT_AUTH_CACHE_TTL_MS;
}

const ttlMs = getAuthCacheTtlMs();

/** Cache for JWT user lookups (keyed by userId). */
export const userByIdCache = new TtlCache<string, User>({ ttlMs, maxEntries: 2000 });

/** Cache for API key validations (keyed by SHA-256 keyHash). */
export const apiKeyAuthCache = new TtlCache<string, ApiKeyAuthResult>({ ttlMs, maxEntries: 2000 });

/** Throttle non-blocking last_used_at writes (at most once per TTL per keyId). */
export const lastUsedWriteLimiter = new TtlCache<string, number>({ ttlMs, maxEntries: 2000 });

/** Cache for project ownership lookups (keyed by projectId). */
export const projectByIdCache = new TtlCache<string, Project>({ ttlMs, maxEntries: 2000 });

/** Cache for suite ownership lookups (keyed by suiteId). */
export const suiteByIdCache = new TtlCache<string, Suite>({ ttlMs, maxEntries: 4000 });

export function invalidateUserAuthCache(userId: string): void {
  if (!userId) return;
  userByIdCache.delete(userId);
  apiKeyAuthCache.deleteWhere((entry) => entry.user.id === userId);
}

export function invalidateApiKeyCacheById(keyId: string): void {
  if (!keyId) return;
  apiKeyAuthCache.deleteWhere((entry) => entry.apiKey.id === keyId);
  lastUsedWriteLimiter.delete(keyId);
}

export function invalidateProjectCache(projectId: string): void {
  if (!projectId) return;
  projectByIdCache.delete(projectId);
  suiteByIdCache.deleteWhere((suite) => suite.projectId === projectId);
}

export function invalidateSuiteCache(suiteId: string): void {
  if (!suiteId) return;
  suiteByIdCache.delete(suiteId);
}

export function clearAllAuthCaches(): void {
  userByIdCache.clear();
  apiKeyAuthCache.clear();
  lastUsedWriteLimiter.clear();
  projectByIdCache.clear();
  suiteByIdCache.clear();
}
