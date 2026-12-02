/*
 * Regression tests for Medium-severity security audit fixes:
 * - Scoped 5m media tokens & ?token= restriction to /api/v1/recorder/proxy and /feedbacks/attachments/
 * - In-memory IP rate limiter returning HTTP 429 + Retry-After
 * - Password reset revokes pre-reset JWTs via password_changed_at / pwdAt check
 * - Public base URL resolution blocking Host header injection
 * - Auth payload string-type guards returning 400 (not 500) on non-string values
 * - LIKE wildcard escaping in auth-store, HTTP security headers, SAMEORIGIN frame policy, TS standards
 *
 * Run: node scripts/test-medium-security.js   (after `npm run build`)
 */
'use strict';
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'http://localhost';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'dummy';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-medium-sec-secret';

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const Module = require('module');
const express = require('express');
const jwt = require('jsonwebtoken');

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, 'FAILED: ' + name);
  passed++;
  console.log('  ✓ ' + name);
}

const root = process.cwd();
const P = (rel) => path.resolve(root, rel);

const stubUsers = {
  u1: {
    id: 'u1',
    username: 'alice',
    email: 'alice@example.com',
    password_hash: '$2a$10$dummyhashvalueforunitestingonly000000000000000000',
    role: 'user',
    status: 'approved',
    password_changed_at: null,
    created_at: '2026-01-01T00:00:00.000Z'
  }
};
let lastUsersUpdate = null;

function buildStubQuery(table) {
  const resultFor = (val) => ({
    maybeSingle: async () => ({
      data: table === 'users' ? (stubUsers[val] ? { ...stubUsers[val] } : null) : null,
      error: null
    }),
    single: async () => ({
      data: table === 'users' ? (stubUsers[val] ? { ...stubUsers[val] } : null) : null,
      error: table === 'users' && stubUsers[val] ? null : { message: 'Not found' }
    })
  });
  return {
    select: () => ({
      eq: (_col, val) => ({
        ...resultFor(val),
        limit: () => resultFor(val)
      }),
      ilike: () => ({
        maybeSingle: async () => ({ data: null, error: null }),
        single: async () => ({ data: null, error: { message: 'Not found' } }),
        limit: () => ({
          maybeSingle: async () => ({ data: null, error: null }),
          single: async () => ({ data: null, error: { message: 'Not found' } })
        })
      })
    }),
    insert: async () => ({ error: null }),
    update: (payload) => ({
      eq: async (_col, id) => {
        if (table === 'users' && stubUsers[id]) {
          lastUsersUpdate = payload;
          Object.assign(stubUsers[id], payload);
        }
        return { error: null };
      }
    })
  };
}

const realLoad = Module._load;
const resolved = (req, parent) => { try { return Module._resolveFilename(req, parent); } catch { return req; } };
Module._load = function (request, parent, isMain) {
  if (resolved(request, parent) === P('dist/server/supabase-client.js')) {
    return { supabase: { from: (table) => buildStubQuery(table) } };
  }
  return realLoad.apply(this, arguments);
};

const { JWT_SECRET, authenticateJWT } = require(P('dist/server/auth-middleware.js'));
const { consumeResetToken } = require(P('dist/server/auth-store.js'));
const { clearAllAuthCaches, getEffectivePasswordChangedAt } = require(P('dist/server/lib/auth-cache.js'));
const { authRoutes } = require(P('dist/server/routes/auth-routes.js'));
const { createRateLimiter } = require(P('dist/security/rate-limiter.js'));
const { resolvePublicBaseUrl } = require(P('dist/server/lib/public-url.js'));

Module._load = realLoad;

(async () => {
  clearAllAuthCaches();

  const app = express();
  app.use(express.json());
  app.use('/api/v1/auth', authRoutes);
  app.get('/api/v1/recorder/proxy', authenticateJWT, (_req, res) => res.json({ ok: true }));
  app.get('/feedbacks/attachments/:name', authenticateJWT, (req, res) => res.json({ ok: true, file: req.params.name }));
  const limiter = createRateLimiter({ windowMs: 60_000, maxRequests: 3, keyPrefix: 'test:unit' });
  app.get('/test/limited', limiter, (_req, res) => res.json({ ok: true }));

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;

  try {
    console.log('\n[1] Scoped media token & ?token= query restriction');
    {
      const sessionJwt = jwt.sign(
        { userId: 'u1', username: 'alice', role: 'user', status: 'approved', pwdAt: '' },
        JWT_SECRET,
        { expiresIn: '1h' }
      );

      const unauthMint = await fetch(`${base}/api/v1/auth/media-token`, { method: 'POST' });
      ok('POST /media-token requires authentication (401)', unauthMint.status === 401);

      const mintRes = await fetch(`${base}/api/v1/auth/media-token`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${sessionJwt}` }
      });
      const mintBody = await mintRes.json();
      ok('POST /media-token returns 5m scoped token', mintRes.status === 200 && mintBody.success && typeof mintBody.token === 'string' && mintBody.expiresInSeconds === 300);

      const queryOnMe = await fetch(`${base}/api/v1/auth/me?token=${encodeURIComponent(sessionJwt)}`);
      ok('?token= query rejected on /api/v1/auth/me (401)', queryOnMe.status === 401);

      const bearerMediaOnMe = await fetch(`${base}/api/v1/auth/me`, {
        headers: { Authorization: `Bearer ${mintBody.token}` }
      });
      ok('Bearer media token rejected on general API /api/v1/auth/me (401)', bearerMediaOnMe.status === 401);

      const proxyWithMedia = await fetch(`${base}/api/v1/recorder/proxy?token=${encodeURIComponent(mintBody.token)}`);
      ok('?token=<mediaToken> accepted on /api/v1/recorder/proxy (200)', proxyWithMedia.status === 200);

      const attWithMedia = await fetch(`${base}/feedbacks/attachments/proof.png?token=${encodeURIComponent(mintBody.token)}`);
      ok('?token=<mediaToken> accepted on /feedbacks/attachments/ (200)', attWithMedia.status === 200);

      const appJs = fs.readFileSync(P('public/js/app.js'), 'utf8');
      const adminHtml = fs.readFileSync(P('public/admin.html'), 'utf8');
      ok('public/js/app.js mints scoped media token via /api/v1/auth/media-token', appJs.includes('/api/v1/auth/media-token') && appJs.includes('fetchScopedMediaToken'));
      ok('public/admin.html avoids raw authToken in attachment href query', !adminHtml.includes('?token=${encodeURIComponent(authToken)}') && adminHtml.includes('openFeedbackAttachment(this.dataset.attachment)'));
    }

    console.log('\n[2] Auth endpoint rate limiting');
    {
      const r1 = await fetch(`${base}/test/limited`);
      const r2 = await fetch(`${base}/test/limited`);
      const r3 = await fetch(`${base}/test/limited`);
      const r4 = await fetch(`${base}/test/limited`);
      ok('rate limiter allows up to maxRequests (200 x 3)', r1.status === 200 && r2.status === 200 && r3.status === 200);
      ok('rate limiter rejects request maxRequests + 1 with 429 and Retry-After', r4.status === 429 && Number(r4.headers.get('retry-after')) >= 1);
    }

    console.log('\n[3] JWT invalidation on password reset');
    {
      clearAllAuthCaches();
      stubUsers.u1.password_changed_at = null;
      const preResetJwt = jwt.sign(
        { userId: 'u1', username: 'alice', role: 'user', status: 'approved', pwdAt: '' },
        JWT_SECRET,
        { expiresIn: '1h' }
      );

      const beforeRes = await fetch(`${base}/api/v1/auth/me`, {
        headers: { Authorization: `Bearer ${preResetJwt}` }
      });
      ok('pre-reset JWT valid before password change (200)', beforeRes.status === 200);

      await consumeResetToken('u1', '$2a$10$updatedhash0000000000000000000000000000000000');
      ok('consumeResetToken persists password_changed_at', typeof lastUsersUpdate?.password_changed_at === 'string' && lastUsersUpdate.password_changed_at.length > 0);

      const afterRes = await fetch(`${base}/api/v1/auth/me`, {
        headers: { Authorization: `Bearer ${preResetJwt}` }
      });
      ok('pre-reset JWT rejected immediately after password reset (401)', afterRes.status === 401);

      const effectiveChangedAt = getEffectivePasswordChangedAt('u1', stubUsers.u1.password_changed_at);
      const postResetJwt = jwt.sign(
        { userId: 'u1', username: 'alice', role: 'user', status: 'approved', pwdAt: effectiveChangedAt },
        JWT_SECRET,
        { expiresIn: '1h' }
      );
      const freshRes = await fetch(`${base}/api/v1/auth/me`, {
        headers: { Authorization: `Bearer ${postResetJwt}` }
      });
      ok('fresh post-reset JWT accepted (200)', freshRes.status === 200);

      const schemaSql = fs.readFileSync(P('supabase/schema.sql'), 'utf8');
      const migrationSql = fs.readFileSync(P('supabase/migration-add-password-changed-at.sql'), 'utf8');
      ok('SQL schema & migration define password_changed_at', schemaSql.includes('password_changed_at') && migrationSql.includes('password_changed_at'));
    }

    console.log('\n[4] Host header injection guard (resolvePublicBaseUrl)');
    {
      const prevEnv = process.env.PUBLIC_BASE_URL;
      try {
        process.env.PUBLIC_BASE_URL = 'https://app.example.com///';
        const fromEnv = resolvePublicBaseUrl({ protocol: 'http', get: () => 'evil.attacker.com' });
        ok('PUBLIC_BASE_URL takes precedence over Host header', fromEnv === 'https://app.example.com');

        delete process.env.PUBLIC_BASE_URL;
        const validHost = resolvePublicBaseUrl({ protocol: 'https', get: () => 'qa.tester.local:8443' });
        ok('valid Host header allowed when PUBLIC_BASE_URL unset', validHost === 'https://qa.tester.local:8443');

        const spoofAt = resolvePublicBaseUrl({ protocol: 'https', get: () => 'evil.com/@phish' });
        const spoofPath = resolvePublicBaseUrl({ protocol: 'https', get: () => 'evil.com/reset' });
        const spoofSpace = resolvePublicBaseUrl({ protocol: 'http', get: () => 'evil.com evil2.com' });
        const emptyHost = resolvePublicBaseUrl({ protocol: 'http', get: () => '' });
        ok('spoofed/invalid Host headers fall back to safe localhost origin', [spoofAt, spoofPath, spoofSpace, emptyHost].every((u) => /^http:\/\/localhost:\d+$/.test(u)));
      } finally {
        if (prevEnv === undefined) delete process.env.PUBLIC_BASE_URL;
        else process.env.PUBLIC_BASE_URL = prevEnv;
      }
    }

    console.log('\n[5] Auth type validation, LIKE escaping, headers, & TS code standards');
    {
      const badReg = await fetch(`${base}/api/v1/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'bob', email: 'bob@example.com', password: ['a', 'b'] })
      });
      const badLogin = await fetch(`${base}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'bob', password: ['a'] })
      });
      const badForgot = await fetch(`${base}/api/v1/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: { $ne: '' } })
      });
      const badReset = await fetch(`${base}/api/v1/auth/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: 'abc', password: ['123456'] })
      });
      ok('non-string payloads return 400 across auth endpoints', [badReg, badLogin, badForgot, badReset].every((r) => r.status === 400));

      const authStoreSrc = fs.readFileSync(P('src/server/auth-store.ts'), 'utf8');
      ok('auth-store escapes LIKE wildcards on ilike queries', (authStoreSrc.match(/escapeLikePattern\(/g) || []).length >= 3);

      const serverIdxSrc = fs.readFileSync(P('src/server/index.ts'), 'utf8');
      ok('server index sets HTTP security headers', ['X-Content-Type-Options', 'Referrer-Policy', 'Permissions-Policy', 'X-Frame-Options', 'Strict-Transport-Security'].every((h) => serverIdxSrc.includes(h)));

      const proxySrc = fs.readFileSync(P('src/server/services/recorder-proxy-service.ts'), 'utf8');
      ok('recorder proxy enforces SAMEORIGIN instead of ALLOWALL', !proxySrc.includes('ALLOWALL') && proxySrc.includes("'SAMEORIGIN'"));

      const tsFiles = [
        'src/security/rate-limiter.ts',
        'src/server/lib/public-url.ts',
        'src/server/lib/auth-cache.ts',
        'src/server/auth-middleware.ts',
        'src/server/auth-store.ts',
        'src/server/routes/auth-routes.ts',
        'src/server/routes/password-reset-routes.ts',
        'src/server/routes/admin-routes.ts',
        'src/server/services/email-service.ts',
        'src/server/routes/email-config-routes.ts',
        'src/server/services/recorder-proxy-service.ts',
        'src/server/index.ts'
      ];
      const tooLong = tsFiles.filter((f) => fs.readFileSync(P(f), 'utf8').split(/\r?\n/).length >= 300);
      ok('all touched/created TS files stay under 300 lines', tooLong.length === 0);

      const anyViolations = tsFiles.filter((f) => /:\s*any\b|\bas\s+any\b/.test(fs.readFileSync(P(f), 'utf8')));
      ok('zero explicit any types in touched/created TS files', anyViolations.length === 0);

      const untypedCatch = tsFiles.filter((f) =>
        fs.readFileSync(P(f), 'utf8')
          .split(/\r?\n/)
          .some((line) => /^\s*(?:\}\s*)?catch\s*\(\s*[a-zA-Z_$][\w$]*\s*\)/.test(line))
      );
      ok('zero untyped catch parameters in touched/created TS files', untypedCatch.length === 0);
    }

    console.log('\nMedium security tests passed: ' + passed);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
