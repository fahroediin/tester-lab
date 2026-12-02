/*
 * Tests for in-memory TTL auth & ownership cache (TtlCache + auth/api-key/project/suite caching).
 *
 * Run: node scripts/test-auth-cache.js   (after `npm run build`)
 */
'use strict';
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'http://localhost';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'dummy';

const assert = require('assert');
const { TtlCache } = require('../dist/server/lib/ttl-cache.js');
const {
  clearAllAuthCaches,
  invalidateUserAuthCache,
  invalidateApiKeyCacheById,
  invalidateProjectCache,
  invalidateSuiteCache,
  invalidateSuiteStoriesCache,
  invalidateUserWorkspaceCache,
  userWorkspaceCache,
  suiteStoriesBySuiteCache
} = require('../dist/server/lib/auth-cache.js');
const { findUserByIdAsync } = require('../dist/server/auth-store.js');
const { validateApiKey } = require('../dist/server/api-key-store.js');
const { getProjectById } = require('../dist/server/folder-store.js');
const { getSuiteById } = require('../dist/server/suite-store.js');

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, 'FAILED: ' + name);
  passed++;
  console.log('  ✓ ' + name);
}

(async () => {
  console.log('\n[1] TtlCache core behavior');
  let now = 1000;
  const cache = new TtlCache({ ttlMs: 500, maxEntries: 2, now: () => now });
  cache.set('a', { userId: 'u1' });
  ok('returns entry before TTL expires', cache.get('a')?.userId === 'u1');
  now = 1501;
  ok('expires entry after TTL elapses', cache.get('a') === undefined);

  // Bounded eviction (maxEntries = 2)
  cache.set('k1', { userId: 'u1' });
  cache.set('k2', { userId: 'u2' });
  cache.set('k3', { userId: 'u3' });
  ok('evicts oldest entry when exceeding maxEntries', cache.size === 2 && cache.get('k1') === undefined && cache.get('k3')?.userId === 'u3');

  // Predicate invalidation
  cache.set('k4', { userId: 'u3' });
  const removed = cache.deleteWhere((v) => v.userId === 'u3');
  ok('deleteWhere removes matching entries', removed === 2 && cache.size === 0);

  // Disabled when ttlMs = 0
  const zeroCache = new TtlCache({ ttlMs: 0, maxEntries: 10 });
  zeroCache.set('x', 'val');
  ok('ttlMs=0 disables caching', zeroCache.get('x') === undefined);

  console.log('\n[2] findUserByIdAsync caching & invalidation');
  clearAllAuthCaches();
  let userFetches = 0;
  const mockUser = {
    id: 'usr-1',
    username: 'alice',
    email: 'alice@example.com',
    passwordHash: 'hash',
    role: 'user',
    status: 'approved',
    createdAt: '2026-01-01T00:00:00Z'
  };
  const fetchUser = async (id) => {
    userFetches++;
    return id === 'usr-1' ? { ...mockUser } : undefined;
  };

  const u1 = await findUserByIdAsync('usr-1', { fetchUser });
  const u2 = await findUserByIdAsync('usr-1', { fetchUser });
  ok('findUserByIdAsync hits cache on second call (1 DB fetch)', userFetches === 1 && u1?.username === 'alice' && u2?.username === 'alice');

  // Returned clone should not allow external mutation to corrupt cache
  u1.username = 'mutated';
  const u3 = await findUserByIdAsync('usr-1', { fetchUser });
  ok('mutating returned user does not corrupt cached entry', u3?.username === 'alice' && userFetches === 1);

  // Unknown user is not cached
  const missing = await findUserByIdAsync('missing', { fetchUser });
  ok('missing user returns undefined', missing === undefined);
  await findUserByIdAsync('missing', { fetchUser });
  ok('missing user is not cached', userFetches === 3);

  // Invalidate user cache forces fresh fetch
  invalidateUserAuthCache('usr-1');
  await findUserByIdAsync('usr-1', { fetchUser });
  ok('invalidateUserAuthCache forces re-fetch', userFetches === 4);

  console.log('\n[3] validateApiKey caching, non-blocking last_used_at, & invalidation');
  clearAllAuthCaches();
  let keyFetches = 0;
  let lastUsedTouches = 0;
  let touchSettled = false;

  const rawKey = 'tl_live_' + 'a'.repeat(64);
  let currentStatus = 'approved';

  const keyDeps = {
    fetchKeyRecord: async () => {
      keyFetches++;
      return {
        id: 'key-1',
        user_id: 'usr-1',
        name: 'CI Key',
        key_hash: 'ignored-in-stub',
        key_prefix: 'tl_live_aaaa...aaaa',
        status: 'active',
        created_at: '2026-01-01T00:00:00Z',
        last_used_at: null,
        revoked_at: null
      };
    },
    fetchUserRow: async () => ({
      id: 'usr-1',
      username: 'alice',
      email: 'alice@example.com',
      password_hash: 'hash',
      role: 'user',
      status: currentStatus,
      created_at: '2026-01-01T00:00:00Z'
    }),
    touchLastUsed: () => {
      lastUsedTouches++;
      return new Promise((resolve) => setTimeout(() => { touchSettled = true; resolve(); }, 80));
    }
  };

  const t0 = Date.now();
  const auth1 = await validateApiKey(rawKey, keyDeps);
  const elapsed = Date.now() - t0;
  ok('validateApiKey returns user and apiKey without awaiting slow touchLastUsed',
    auth1 !== null && auth1.user.username === 'alice' && elapsed < 60 && !touchSettled);

  const auth2 = await validateApiKey(rawKey, keyDeps);
  ok('second validateApiKey call hits cache (1 fetchKeyRecord, throttled touchLastUsed)',
    auth2 !== null && keyFetches === 1 && lastUsedTouches === 1);

  // Revoking key by id invalidates cache immediately
  invalidateApiKeyCacheById('key-1');
  await validateApiKey(rawKey, keyDeps);
  ok('invalidateApiKeyCacheById forces fresh DB check', keyFetches === 2);

  // Rejecting/suspending user invalidates both user cache and api key cache
  currentStatus = 'rejected';
  invalidateUserAuthCache('usr-1');
  const authAfterReject = await validateApiKey(rawKey, keyDeps);
  ok('rejected user is blocked immediately after invalidateUserAuthCache', authAfterReject === null && keyFetches === 3);

  // Non-approved user result is never cached
  currentStatus = 'approved';
  const authAfterApprove = await validateApiKey(rawKey, keyDeps);
  ok('non-approved rejection was not cached', authAfterApprove !== null && keyFetches === 4);

  console.log('\n[4] Project & Suite lookup cache + cascade invalidation');
  clearAllAuthCaches();
  let projFetches = 0;
  let suiteFetches = 0;
  const fetchProject = async (id) => {
    projFetches++;
    return { id, userId: 'usr-1', name: 'BPJS Core', description: '', createdAt: '2026-01-01T00:00:00Z' };
  };
  const fetchSuite = async (id) => {
    suiteFetches++;
    return { id, projectId: 'proj-1', name: 'Login Suite', description: '', createdAt: '2026-01-01T00:00:00Z', scenarioOrder: [] };
  };

  await getProjectById('proj-1', { fetchProject });
  await getProjectById('proj-1', { fetchProject });
  ok('getProjectById caches project lookup', projFetches === 1);

  await getSuiteById('suite-1', { fetchSuite });
  await getSuiteById('suite-1', { fetchSuite });
  ok('getSuiteById caches suite lookup', suiteFetches === 1);

  invalidateSuiteCache('suite-1');
  await getSuiteById('suite-1', { fetchSuite });
  ok('invalidateSuiteCache clears cached suite', suiteFetches === 2);

  invalidateProjectCache('proj-1');
  await getProjectById('proj-1', { fetchProject });
  await getSuiteById('suite-1', { fetchSuite });
  ok('invalidateProjectCache clears project AND its cached suites', projFetches === 2 && suiteFetches === 3);

  console.log('\n[5] Workspace & Suite Stories cache invalidation');
  clearAllAuthCaches();
  userWorkspaceCache.set('usr-1', { history: [{ id: 'h1' }] });
  userWorkspaceCache.set('usr-2', { history: [{ id: 'h2' }] });
  suiteStoriesBySuiteCache.set('suite-1', [{ id: 'st-1', criteria: [] }]);
  ok('workspace and suiteStories caches store entries',
    userWorkspaceCache.get('usr-1') !== undefined &&
    suiteStoriesBySuiteCache.get('suite-1') !== undefined);

  invalidateSuiteStoriesCache('suite-1', 'usr-1');
  ok('invalidateSuiteStoriesCache clears target suite stories and owner workspace only',
    suiteStoriesBySuiteCache.get('suite-1') === undefined &&
    userWorkspaceCache.get('usr-1') === undefined &&
    userWorkspaceCache.get('usr-2') !== undefined);

  userWorkspaceCache.set('usr-1', { history: [] });
  invalidateUserWorkspaceCache();
  ok('invalidateUserWorkspaceCache() clears all user workspaces when userId omitted',
    userWorkspaceCache.size === 0);

  console.log('\nALL AUTH CACHE TESTS PASSED (' + passed + ' assertions)\n');
})().catch((e) => { console.error(e); process.exit(1); });
