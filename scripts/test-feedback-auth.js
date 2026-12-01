/*
 * Tests enforcing authentication on feedback submission (backend route + UI guards).
 *
 * Run: node scripts/test-feedback-auth.js   (after `npm run build`)
 */
'use strict';
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'http://localhost';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'dummy';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-feedback-secret';

const fs = require('fs');
const path = require('path');
const http = require('http');
const assert = require('assert');
const express = require('express');
const jwt = require('jsonwebtoken');

const { JWT_SECRET } = require('../dist/server/auth-middleware.js');
const { userByIdCache, clearAllAuthCaches } = require('../dist/server/lib/auth-cache.js');
const { createFeedbackRoutes } = require('../dist/server/routes/feedback-routes.js');

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, 'FAILED: ' + name);
  passed++;
  console.log('  ✓ ' + name);
}

async function requestJson(baseUrl, body, headers = {}) {
  const res = await fetch(`${baseUrl}/api/v1/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body)
  });
  const data = await res.json();
  return { status: res.status, data };
}

(async () => {
  console.log('\n[1] Feedback route auth enforcement');
  clearAllAuthCaches();

  userByIdCache.set('user-approved-1', {
    id: 'user-approved-1',
    username: 'qa_approved',
    email: 'qa@example.com',
    passwordHash: 'hash',
    role: 'user',
    status: 'approved',
    createdAt: '2026-01-01T00:00:00Z'
  });

  userByIdCache.set('user-pending-1', {
    id: 'user-pending-1',
    username: 'qa_pending',
    email: 'pending@example.com',
    passwordHash: 'hash',
    role: 'user',
    status: 'pending',
    createdAt: '2026-01-01T00:00:00Z'
  });

  const savedEntries = [];
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.use('/api/v1/feedback', createFeedbackRoutes({
    uploadAttachment: async () => ({ error: null }),
    saveFeedback: async (entry) => {
      savedEntries.push(entry);
      return { error: null };
    }
  }));

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const unauth = await requestJson(baseUrl, { type: 'Functional', details: 'Unauth probe' });
    ok('rejects unauthenticated request with 401', unauth.status === 401 && unauth.data.success === false);
    ok('does not save unauthenticated feedback', savedEntries.length === 0);

    const invalidJwt = await requestJson(
      baseUrl,
      { type: 'Functional', details: 'Bad token' },
      { Authorization: 'Bearer not-a-valid-jwt' }
    );
    ok('rejects malformed JWT with 401', invalidJwt.status === 401 && savedEntries.length === 0);

    const pendingToken = jwt.sign({ userId: 'user-pending-1' }, JWT_SECRET);
    const pendingRes = await requestJson(
      baseUrl,
      { type: 'Functional', details: 'Pending account' },
      { Authorization: `Bearer ${pendingToken}` }
    );
    ok('rejects pending account with 403', pendingRes.status === 403 && savedEntries.length === 0);

    const approvedToken = jwt.sign({ userId: 'user-approved-1' }, JWT_SECRET);
    const blankRes = await requestJson(
      baseUrl,
      { type: 'Functional', details: '   ' },
      { Authorization: `Bearer ${approvedToken}` }
    );
    ok('rejects blank details from authenticated user with 400', blankRes.status === 400 && savedEntries.length === 0);

    const validRes = await requestJson(
      baseUrl,
      { type: 'Functional', details: '  Login feedback check  ' },
      { Authorization: `Bearer ${approvedToken}` }
    );
    ok('allows authenticated approved user to submit feedback', validRes.status === 200 && validRes.data.success === true);
    ok('persists trimmed feedback payload', savedEntries.length === 1 && savedEntries[0].details === 'Login feedback check');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    clearAllAuthCaches();
  }

  console.log('\n[2] Frontend visibility and auth header wiring');
  const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  const styleCss = fs.readFileSync(path.join(__dirname, '..', 'public', 'css', 'style.css'), 'utf8');
  const appJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'app.js'), 'utf8');

  ok('floating feedback button starts hidden in public/index.html', /id="floatingFeedbackBtn"[^>]*style="display:\s*none;?"/.test(indexHtml));
  ok('CSS shows floating feedback button when has-auth-token is active', /\.has-auth-token\s+#floatingFeedbackBtn/.test(styleCss));
  ok('setAuthenticatedLayout controls floatingFeedbackBtn visibility', appJs.includes("getElementById('floatingFeedbackBtn')"));
  ok('submitFeedback sends getAuthHeaders()', /fetch\('\/api\/v1\/feedback',\s*\{[\s\S]*?headers:\s*getAuthHeaders\(\)/.test(appJs));
  ok('openFeedbackModal guards against unauthenticated state', /function openFeedbackModal\(\)\s*\{[\s\S]*?if\s*\(!authToken\s*\|\|\s*!currentUser\)/.test(appJs));

  console.log(`\n${passed} passed`);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
