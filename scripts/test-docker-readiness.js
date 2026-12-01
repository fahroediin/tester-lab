/*
 * Tests for Docker / production readiness fixes:
 * - Public HTML fallback resolution (dist/public when public/ is absent in Docker)
 * - Dry-run Playwright 1.62+ relative testDir & direct binary resolution
 * - API error HTTP logging filter
 *
 * Run: node scripts/test-docker-readiness.js   (after `npm run build`)
 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, 'FAILED: ' + name);
  passed++;
  console.log('  ✓ ' + name);
}

(async () => {
  console.log('\n[docker-readiness] resolvePublicFile');
  const { resolvePublicFile } = require('../dist/server/lib/public-path.js');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tl-pub-test-'));
  try {
    // 1. Docker runtime case: only dist/public exists, no public/
    const distPubDir = path.join(tmp, 'dist', 'public');
    fs.mkdirSync(distPubDir, { recursive: true });
    fs.writeFileSync(path.join(distPubDir, 'landing.html'), '<h1>landing</h1>');
    fs.writeFileSync(path.join(distPubDir, 'index.html'), '<h1>app</h1>');

    const resolvedDocker = resolvePublicFile('landing.html', tmp);
    ok('resolves dist/public/landing.html when public/ is absent',
      resolvedDocker === path.join(distPubDir, 'landing.html'));

    // 2. Local dev case: public/ exists and takes precedence over dist/public/
    const devPubDir = path.join(tmp, 'public');
    fs.mkdirSync(devPubDir, { recursive: true });
    fs.writeFileSync(path.join(devPubDir, 'landing.html'), '<h1>dev landing</h1>');

    const resolvedDev = resolvePublicFile('landing.html', tmp);
    ok('prefers public/landing.html when both exist',
      resolvedDev === path.join(devPubDir, 'landing.html'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }

  console.log('\n[docker-readiness] dry-run Playwright 1.62+ config & binary');
  const {
    buildDryRunPlaywrightConfig,
    buildDryRunArgs,
    resolvePlaywrightBin
  } = require('../dist/validator/dry-run-engine.js');

  const cfg = buildDryRunPlaywrightConfig('dryrun.spec.ts');
  ok('dry-run config uses relative testDir "."', /testDir:\s*['"]\.['"]/.test(cfg));
  ok('dry-run config sets testMatch to spec filename', /testMatch:\s*['"]dryrun\.spec\.ts['"]/.test(cfg));

  const args = buildDryRunArgs('dryrun_healed.spec.ts');
  ok('dry-run args invoke test with basename',
    args[0] === 'test' && args[1] === 'dryrun_healed.spec.ts' && args[2] === '--config=playwright.config.ts');

  ok('resolvePlaywrightBin linux points to node_modules/.bin/playwright',
    resolvePlaywrightBin('/app', 'linux') === path.join('/app', 'node_modules', '.bin', 'playwright'));
  ok('resolvePlaywrightBin win32 points to playwright.cmd',
    resolvePlaywrightBin('C:\\app', 'win32') === path.join('C:\\app', 'node_modules', '.bin', 'playwright.cmd'));

  console.log('\n[docker-readiness] shouldLogHttpError');
  const { shouldLogHttpError } = require('../dist/server/lib/event-logger.js');
  ok('logs /api/v1/run-test with 503', shouldLogHttpError('/api/v1/run-test', 503) === true);
  ok('logs /api/v1/auth/login with 401', shouldLogHttpError('/api/v1/auth/login', 401) === true);
  ok('skips /api/v1/auth/me with 200', shouldLogHttpError('/api/v1/auth/me', 200) === false);
  ok('skips /healthz even on 503', shouldLogHttpError('/healthz', 503) === false);
  ok('skips static assets 404', shouldLogHttpError('/favicon.ico', 404) === false);

  console.log('\nALL DOCKER READINESS TESTS PASSED (' + passed + ' assertions)\n');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
