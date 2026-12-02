/*
 * Regression test for SSRF-via-redirect in the recorder asset proxy.
 *
 * handleRecorderProxy re-checks the FINAL url after redirects (assertSafeProxyUrl
 * on upstreamResponse.url). handleAssetProxy must do the same: a public origin
 * that 30x-redirects a sub-resource to an internal address must NOT be proxied.
 *
 * Run: node scripts/test-asset-proxy-redirect.js   (after `npm run build`)
 */
'use strict';
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'http://localhost';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'dummy';

const assert = require('assert');
const { handleAssetProxy } = require('../dist/server/services/recorder-proxy-service.js');
const { createProxyGrant, PROXY_GRANT_COOKIE } = require('../dist/security/proxy-grant.js');
const { JWT_SECRET } = require('../dist/server/auth-middleware.js');

let passed = 0;
function ok(name, cond) { assert.ok(cond, 'FAILED: ' + name); passed++; console.log('  ✓ ' + name); }

function makeReq(originalUrl, opts = {}) {
  return {
    path: originalUrl.split('?')[0],
    originalUrl,
    method: 'GET',
    headers: { ...(opts.headers || {}) }
  };
}
function makeRes() {
  return {
    statusCode: 200, headers: {}, bodySent: null, _ended: false,
    status(c) { this.statusCode = c; return this; },
    setHeader(k, v) { this.headers[k] = v; },
    removeHeader(k) { delete this.headers[k]; },
    send(b) { this.bodySent = b; this._ended = true; return this; }
  };
}

(async () => {
  console.log('\n[asset-proxy] auth grant and redirect-to-internal blocking');

  const realFetch = global.fetch;

  try {
    // Case 1: unauthenticated request with unsigned __tl_proxy_origin or Referer must NOT fetch
    let fetchCalled = false;
    global.fetch = async () => { fetchCalled = true; throw new Error('must not be called'); };

    const unauthReqCookie = makeReq('/app.js', { headers: { cookie: '__tl_proxy_origin=https%3A%2F%2Fevil.example' } });
    let next1 = false;
    await handleAssetProxy(unauthReqCookie, makeRes(), () => { next1 = true; });
    ok('unsigned __tl_proxy_origin cookie is ignored without fetch', next1 && !fetchCalled);

    const unauthReqReferer = makeReq('/app.js', { headers: { referer: 'https://tl.example/api/v1/recorder/proxy?url=https://evil.example' } });
    let next2 = false;
    await handleAssetProxy(unauthReqReferer, makeRes(), () => { next2 = true; });
    ok('unauthenticated Referer alone is ignored without fetch', next2 && !fetchCalled);

    // Case 2: real 302 redirect from public origin -> internal metadata must be aborted BEFORE 2nd hop
    const grant = createProxyGrant('u1', 'https://public-site.example', JWT_SECRET);
    const fetchedUrls = [];
    global.fetch = async (url) => {
      fetchedUrls.push(url);
      return {
        status: 302,
        headers: { get: (k) => (k.toLowerCase() === 'location' ? 'http://169.254.169.254/latest/meta-data/' : null) },
        text: async () => '',
        arrayBuffer: async () => new ArrayBuffer(0)
      };
    };

    const req302 = makeReq('/app.js', { headers: { cookie: `${PROXY_GRANT_COOKIE}=${encodeURIComponent(grant)}` } });
    const res302 = makeRes();
    let next302 = false;
    await handleAssetProxy(req302, res302, () => { next302 = true; });
    ok('302 redirect target to internal IP is never fetched on hop 2', fetchedUrls.length === 1 && !fetchedUrls.some((u) => u.includes('169.254.169.254')));
    ok('302 redirect to internal falls through without serving body', next302 && !res302.bodySent);

    // Case 3: response with final .url pointing internal must not be proxied
    global.fetch = async () => ({
      status: 200,
      url: 'http://169.254.169.254/latest/meta-data/',
      headers: { get: () => 'text/html' },
      text: async () => '<html><body>SECRET INTERNAL</body></html>',
      arrayBuffer: async () => new ArrayBuffer(0)
    });

    const req = makeReq('/app.js', { headers: { cookie: `${PROXY_GRANT_COOKIE}=${encodeURIComponent(grant)}` } });
    const res = makeRes();
    let nextCalled = false;
    await handleAssetProxy(req, res, () => { nextCalled = true; });

    const leaked = typeof res.bodySent === 'string' && res.bodySent.includes('SECRET INTERNAL');
    ok('internal redirect body is NOT proxied to client', !leaked);
    ok('falls through (next) or errors instead of serving internal content', nextCalled || !res.bodySent);
  } finally {
    global.fetch = realFetch;
  }

  console.log('\nALL ASSET-PROXY REDIRECT TESTS PASSED (' + passed + ' assertions)\n');
})().catch((e) => { console.error(e); process.exit(1); });
