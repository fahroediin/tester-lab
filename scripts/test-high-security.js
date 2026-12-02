/*
 * Regression tests for High-severity audit fixes:
 * - Stored XSS escaping in public/admin.html and public/js/app.js
 * - IDOR protection on POST /api/v1/run-test (historyId + suiteId ownership)
 * - DNS rebinding, proxy grant verification, /inspect-dom, and DOMExtractor SSRF guards
 * - Recorder session owner binding + writeToken authentication on /ingest & /session
 *
 * Run: node scripts/test-high-security.js   (after `npm run build`)
 */
'use strict';
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'http://localhost';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'dummy';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-high-sec-secret';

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

// Load testRoutes with stubbed flow-history-store, folder-store, and suite-store
const realLoad = Module._load;
const resolved = (req, parent) => { try { return Module._resolveFilename(req, parent); } catch { return req; } };
let updateHistoryCalled = 0;
const stubHistoryRecords = {
  'hist-user1': { id: 'hist-user1', userId: 'u1', username: 'alice', status: 'GENERATED' },
  'hist-user2': { id: 'hist-user2', userId: 'u2', username: 'bob', status: 'GENERATED' }
};

Module._load = function (request, parent, isMain) {
  const r = resolved(request, parent);
  if (r === P('dist/server/flow-history-store.js')) {
    return {
      getHistoryById: async (id) => stubHistoryRecords[id],
      addHistory: async (rec) => ({ ...rec, id: 'hist-new' }),
      updateHistory: async (id, upd) => { updateHistoryCalled++; return { id, ...upd }; },
      findScenarioByIdentity: async () => undefined
    };
  }
  if (r === P('dist/server/folder-store.js')) {
    return { getFolderById: async (id) => (id === 'proj-u2' ? { id: 'proj-u2', userId: 'u2' } : { id: 'proj-u1', userId: 'u1' }) };
  }
  if (r === P('dist/server/suite-store.js')) {
    return { getSuiteById: async (id) => (id === 'suite-u2' ? { id: 'suite-u2', projectId: 'proj-u2' } : { id: 'suite-u1', projectId: 'proj-u1' }) };
  }
  return realLoad.apply(this, arguments);
};

const { testRoutes } = require(P('dist/server/routes/test-routes.js'));
Module._load = realLoad;

const { JWT_SECRET } = require(P('dist/server/auth-middleware.js'));
const { userByIdCache, clearAllAuthCaches } = require(P('dist/server/lib/auth-cache.js'));
const { recorderRoutes } = require(P('dist/server/routes/recorder-routes.js'));
const { isRecordOwnerOrAdmin } = require(P('dist/server/services/history-edit-service.js'));
const { createProxyGrant, verifyProxyGrant } = require(P('dist/security/proxy-grant.js'));
const { resolveAndAssertSafeUrl } = require(P('dist/security/url-guard.js'));
const { validateDSL } = require(P('dist/validator/dsl-validator.js'));
const { DOMExtractor } = require(P('dist/crawler/dom-extractor.js'));

(async () => {
  console.log('\n[1] XSS escaping in public/admin.html and public/js/app.js');
  {
    const adminHtml = fs.readFileSync(P('public/admin.html'), 'utf8');
    const appJs = fs.readFileSync(P('public/js/app.js'), 'utf8');

    ok('admin.html escapes u.username & u.email', adminHtml.includes('${escapeHtml(u.username)}') && adminHtml.includes('${escapeHtml(u.email)}'));
    ok('admin.html escapes log fields', adminHtml.includes('${escapeHtml(log.username)}') && adminHtml.includes('${escapeHtml(log.action)}') && adminHtml.includes('${escapeHtml(log.details)}'));
    ok('admin.html escapes feedback fields & safeHref', adminHtml.includes('${escapeHtml(f.type)}') && adminHtml.includes('${escapeHtml(f.details)}') && adminHtml.includes('safeHref(f.attachmentUrl)'));
    ok('app.js escapes renderSteps input attributes', appJs.includes('${escapeHtml(step.targetLabel') && appJs.includes('${escapeHtml(step.value') && appJs.includes('${escapeHtml(step.description'));
    ok('app.js escapes authUserBar & removes dead loadAdminUsers', appJs.includes('${escapeHtml(currentUser.username)}') && !appJs.includes('function loadAdminUsers'));
    ok('app.js removes duplicate escapeHtml declaration', (appJs.match(/function escapeHtml\(/g) || []).length === 1);
  }

  console.log('\n[2] IDOR guard on POST /api/v1/run-test and isRecordOwnerOrAdmin');
  {
    ok('owner access allowed', isRecordOwnerOrAdmin('u1', { id: 'u1', role: 'user' }) === true);
    ok('admin access allowed', isRecordOwnerOrAdmin('u1', { id: 'u2', role: 'admin' }) === true);
    ok('cross-user blocked', isRecordOwnerOrAdmin('u1', { id: 'u2', role: 'user' }) === false);
    ok('missing owner rejected', isRecordOwnerOrAdmin(null, { id: 'u1', role: 'admin' }) === false);

    const runLayer = testRoutes.stack.find((l) => l.route && l.route.path === '/run-test' && l.route.methods.post);
    const runHandler = runLayer.route.stack[runLayer.route.stack.length - 1].handle;
    const makeRes = () => ({ statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } });

    updateHistoryCalled = 0;
    const res403 = makeRes();
    await runHandler({
      user: { id: 'u1', username: 'alice', role: 'user' },
      body: { code: "await page.goto('https://example.com');", historyId: 'hist-user2' }
    }, res403);
    ok('cross-user historyId returns HTTP 403', res403.statusCode === 403);
    ok('updateHistory never called on cross-user historyId', updateHistoryCalled === 0);

    const res404 = makeRes();
    await runHandler({
      user: { id: 'u1', username: 'alice', role: 'user' },
      body: { code: "await page.goto('https://example.com');", historyId: 'hist-missing' }
    }, res404);
    ok('unknown historyId returns HTTP 404', res404.statusCode === 404);
  }

  console.log('\n[3] Proxy grant, DNS rebinding, /inspect-dom, and DOMExtractor SSRF');
  {
    const grant = createProxyGrant('u1', 'https://example.com/path', JWT_SECRET, 60000);
    const verified = verifyProxyGrant(grant, JWT_SECRET);
    ok('valid proxy grant verifies origin', verified && verified.uid === 'u1' && verified.origin === 'https://example.com');
    ok('tampered proxy grant rejected', verifyProxyGrant(grant + 'x', JWT_SECRET) === null);
    ok('expired proxy grant rejected', verifyProxyGrant(createProxyGrant('u1', 'https://example.com', JWT_SECRET, -1000), JWT_SECRET) === null);

    const rebindCheck = await resolveAndAssertSafeUrl('http://rebind.attacker.example/', {
      lookup: async () => [{ address: '127.0.0.1', family: 4 }]
    });
    ok('DNS lookup resolving to 127.0.0.1 rejected', rebindCheck.ok === false);

    const metaLookupCheck = await resolveAndAssertSafeUrl('http://meta.attacker.example/', {
      allowPrivateNetwork: true,
      lookup: async () => [{ address: '169.254.169.254', family: 4 }]
    });
    ok('DNS lookup resolving to 169.254.169.254 rejected even with allowPrivateNetwork', metaLookupCheck.ok === false);

    const publicLookupCheck = await resolveAndAssertSafeUrl('https://public.example/', {
      lookup: async () => [{ address: '93.184.216.34', family: 4 }]
    });
    ok('DNS lookup resolving to public IP allowed', publicLookupCheck.ok === true);

    ok('validateDSL blocks localhost by default', validateDSL({ testSuite: 'T', targetUrl: 'http://127.0.0.1:3000/', steps: [{ step: 1, action: 'click', targetLabel: 'x' }] }).valid === false);
    ok('validateDSL blocks metadata IP', validateDSL({ testSuite: 'T', targetUrl: 'http://169.254.169.254/latest/', steps: [{ step: 1, action: 'click', targetLabel: 'x' }] }).valid === false);

    const inspectLayer = testRoutes.stack.find((l) => l.route && l.route.path === '/inspect-dom' && l.route.methods.post);
    const inspectHandler = inspectLayer.route.stack[inspectLayer.route.stack.length - 1].handle;
    const makeRes = () => ({ statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } });

    const rInspectLocal = makeRes();
    await inspectHandler({ user: { id: 'u1', username: 'alice', role: 'user' }, body: { url: 'http://127.0.0.1:3000/' } }, rInspectLocal);
    ok('/inspect-dom rejects 127.0.0.1 with HTTP 400', rInspectLocal.statusCode === 400);

    const rInspectFile = makeRes();
    await inspectHandler({ user: { id: 'u1', username: 'alice', role: 'user' }, body: { url: 'file:///etc/passwd' } }, rInspectFile);
    ok('/inspect-dom rejects file:// with HTTP 400', rInspectFile.statusCode === 400);

    let browserLaunched = false;
    const ext = new DOMExtractor();
    let extractorThrew = false;
    try {
      await ext.extractCandidates('http://169.254.169.254/latest/', {
        launchBrowser: async () => { browserLaunched = true; throw new Error('should not launch'); }
      });
    } catch {
      extractorThrew = true;
    }
    ok('DOMExtractor rejects metadata URL before launching Chromium', extractorThrew && !browserLaunched);
  }

  console.log('\n[4] Recorder session owner binding & writeToken enforcement');
  {
    clearAllAuthCaches();
    userByIdCache.set('rec-u1', { id: 'rec-u1', username: 'alice', email: 'a@x.com', passwordHash: 'h', role: 'user', status: 'approved', createdAt: '2026-01-01T00:00:00Z' });
    userByIdCache.set('rec-u2', { id: 'rec-u2', username: 'bob', email: 'b@x.com', passwordHash: 'h', role: 'user', status: 'approved', createdAt: '2026-01-01T00:00:00Z' });
    const tokU1 = jwt.sign({ userId: 'rec-u1' }, JWT_SECRET);
    const tokU2 = jwt.sign({ userId: 'rec-u2' }, JWT_SECRET);

    const app = express();
    app.use(express.json());
    app.use('/api/v1/recorder', recorderRoutes);
    const server = http.createServer(app);
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${server.address().port}/api/v1/recorder`;

    try {
      const unauthIngest = await fetch(`${base}/ingest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: 'arbitrary_sess_1234', step: { action: 'click', targetLabel: 'X' } })
      });
      ok('unauthenticated ingest without writeToken rejected (401)', unauthIngest.status === 401);

      const unknownSessionIngest = await fetch(`${base}/ingest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: 'unknown_session_12345', writeToken: 'fake', step: { action: 'click', targetLabel: 'X' } })
      });
      ok('ingest for non-existent session returns 404 (no arbitrary creation)', unknownSessionIngest.status === 404);

      const createRes = await fetch(`${base}/session`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokU1}` }
      });
      const created = await createRes.json();
      ok('authenticated user can allocate recorder session', createRes.status === 201 && created.sessionId && created.writeToken);

      const badTokIngest = await fetch(`${base}/ingest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: created.sessionId, writeToken: 'wrong-token', step: { action: 'click', targetLabel: 'X' } })
      });
      ok('ingest with invalid writeToken rejected (403)', badTokIngest.status === 403);

      const okIngest = await fetch(`${base}/ingest`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId: created.sessionId, writeToken: created.writeToken, step: { action: 'click', targetLabel: 'Login' } })
      });
      ok('ingest with valid writeToken succeeds (200)', okIngest.status === 200);

      const crossRead = await fetch(`${base}/session/${created.sessionId}/steps`, { headers: { Authorization: `Bearer ${tokU2}` } });
      ok('cross-user GET recorder steps blocked (403)', crossRead.status === 403);

      const crossDelete = await fetch(`${base}/session/${created.sessionId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${tokU2}` } });
      ok('cross-user DELETE recorder session blocked (403)', crossDelete.status === 403);

      const ownerRead = await fetch(`${base}/session/${created.sessionId}/steps`, { headers: { Authorization: `Bearer ${tokU1}` } });
      const ownerData = await ownerRead.json();
      ok('owner can read recorded steps (200)', ownerRead.status === 200 && ownerData.steps.length === 1 && ownerData.steps[0].targetLabel === 'Login');

      const ownerDel = await fetch(`${base}/session/${created.sessionId}`, { method: 'DELETE', headers: { Authorization: `Bearer ${tokU1}` } });
      ok('owner can delete own session (200)', ownerDel.status === 200);
    } finally {
      server.close();
    }
  }

  console.log('\nALL HIGH SECURITY CHECKS PASSED (' + passed + ' assertions)\n');
})().catch((e) => { console.error(e); process.exit(1); });
