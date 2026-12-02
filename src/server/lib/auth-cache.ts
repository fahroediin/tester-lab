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

/** Cache for assembled per-user workspace snapshot (history + projects + suites + stories). */
export const userWorkspaceCache = new TtlCache<string, unknown>({ ttlMs, maxEntries: 500 });

/** Cache for per-suite User Story + Acceptance Criteria trees (keyed by suiteId). */
export const suiteStoriesBySuiteCache = new TtlCache<string, unknown>({ ttlMs, maxEntries: 2000 });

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

export function invalidateUserWorkspaceCache(userId?: string): void {
  if (userId) {
    userWorkspaceCache.delete(userId);
  } else {
    userWorkspaceCache.clear();
  }
}

export function invalidateSuiteStoriesCache(suiteId?: string, userId?: string): void {
  if (suiteId) {
    suiteStoriesBySuiteCache.delete(suiteId);
  } else {
    suiteStoriesBySuiteCache.clear();
  }
  invalidateUserWorkspaceCache(userId);
}

export function invalidateProjectCache(projectId: string): void {
  if (!projectId) return;
  projectByIdCache.delete(projectId);
  suiteByIdCache.deleteWhere((suite) => suite.projectId === projectId);
  userWorkspaceCache.clear();
}

export function invalidateSuiteCache(suiteId: string): void {
  if (!suiteId) return;
  suiteByIdCache.delete(suiteId);
  userWorkspaceCache.clear();
}

/** Track password reset timestamps in-memory so prior JWTs revoke even without DB migration. */
export const passwordChangeCache = new Map<string, string>();

export function recordPasswordChange(userId: string, changedAtIso: string): void {
  if (!userId || !changedAtIso) return;
  passwordChangeCache.set(userId, changedAtIso);
}

export function getEffectivePasswordChangedAt(userId: string, dbChangedAt?: string): string | undefined {
  const mem = passwordChangeCache.get(userId);
  if (mem && dbChangedAt) return mem > dbChangedAt ? mem : dbChangedAt;
  return mem || dbChangedAt;
}

export function clearAllAuthCaches(): void {
  userByIdCache.clear();
  apiKeyAuthCache.clear();
  lastUsedWriteLimiter.clear();
  projectByIdCache.clear();
  suiteByIdCache.clear();
  userWorkspaceCache.clear();
  suiteStoriesBySuiteCache.clear();
  passwordChangeCache.clear();
}
