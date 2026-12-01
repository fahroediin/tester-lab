/*
 * Tests for DOMExtractor concurrency isolation & Chromium launch options.
 *
 * Regression test for:
 * 1. Singleton DOMExtractor `this.browser` race condition under parallel runs
 *    (Worker A finishing and closing Worker B's active browser).
 * 2. `--disable-dev-shm-usage` passed to Chromium in DOMExtractor, DryRunEngine,
 *    and test-runner-service.
 *
 * Run: node scripts/test-dom-extractor.js   (after `npm run build`)
 */
'use strict';
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'http://localhost';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'dummy';

const assert = require('assert');
const { DOMExtractor, buildChromiumLaunchOptions } = require('../dist/crawler/dom-extractor.js');
const { buildDryRunPlaywrightConfig } = require('../dist/validator/dry-run-engine.js');
const { buildRunnerPlaywrightConfig } = require('../dist/server/services/test-runner-service.js');

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, 'FAILED: ' + name);
  passed++;
  console.log('  ✓ ' + name);
}

function deferred() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

function createFakeBrowser(id, opts = {}) {
  const state = {
    id,
    browserClosed: false,
    browserCloseCount: 0,
    contextClosed: false,
    contextCloseCount: 0,
    pageEvaluated: false
  };

  const page = {
    url: () => 'https://example.com/' + id,
    goto: async () => {
      if (opts.gotoGate) await opts.gotoGate.promise;
      if (opts.throwOnGoto) throw new Error('Simulated goto error');
    },
    waitForLoadState: async () => {},
    waitForSelector: async () => {},
    waitForTimeout: async () => {},
    evaluate: async () => {
      if (state.browserClosed || state.contextClosed) {
        throw new Error('page.evaluate: Target page, context or browser has been closed');
      }
      state.pageEvaluated = true;
      return [
        {
          tagName: 'button',
          id: 'btn-' + id,
          name: '',
          testId: 'submit-' + id,
          placeholder: '',
          ariaLabel: '',
          innerText: 'Submit',
          labelText: '',
          hasDirectLabel: false,
          role: 'button',
          type: 'button',
          isVisible: true,
          isInIframe: false,
          boundingBox: { x: 10, y: 10, width: 100, height: 40 }
        }
      ];
    }
  };

  const context = {
    newPage: async () => page,
    close: async () => {
      state.contextClosed = true;
      state.contextCloseCount++;
    }
  };

  const browser = {
    newContext: async () => context,
    close: async () => {
      state.browserClosed = true;
      state.browserCloseCount++;
    }
  };

  return { browser, state };
}

(async () => {
  console.log('\n[1] Chromium launch options include --disable-dev-shm-usage');
  ok('buildChromiumLaunchOptions is exported', typeof buildChromiumLaunchOptions === 'function');
  const launchOpts = buildChromiumLaunchOptions(true);
  ok('headless flag is preserved', launchOpts.headless === true);
  ok('args includes --disable-dev-shm-usage', Array.isArray(launchOpts.args) && launchOpts.args.includes('--disable-dev-shm-usage'));

  const dryRunCfg = buildDryRunPlaywrightConfig('dryrun.spec.ts');
  ok('dry-run config includes --disable-dev-shm-usage', dryRunCfg.includes('--disable-dev-shm-usage'));

  ok('buildRunnerPlaywrightConfig is exported', typeof buildRunnerPlaywrightConfig === 'function');
  const runnerCfg = buildRunnerPlaywrightConfig({
    testFileName: 'manual_run.spec.ts',
    manualTimeout: 120000,
    isHeaded: false,
    slowMo: 0
  });
  ok('runner config includes --disable-dev-shm-usage', runnerCfg.includes('--disable-dev-shm-usage'));
  ok('headless runner config disables video recording', runnerCfg.includes("headless: true") && runnerCfg.includes("video: 'off'"));

  const headedRunnerCfg = buildRunnerPlaywrightConfig({
    testFileName: 'manual_run.spec.ts',
    manualTimeout: 120000,
    isHeaded: true,
    slowMo: 1000
  });
  ok('headed runner config enables video recording', headedRunnerCfg.includes("headless: false") && headedRunnerCfg.includes("video: 'on'"));

  console.log('\n[2] Shared DOMExtractor singleton does not cross-close concurrent browsers');
  const extractor = new DOMExtractor();
  ok('DOMExtractor holds no mutable browser property', !('browser' in extractor));

  const gateA = deferred();
  const gateB = deferred();
  const fakeA = createFakeBrowser('A', { gotoGate: gateA });
  const fakeB = createFakeBrowser('B', { gotoGate: gateB });
  const launchLog = [];

  const mockMatcher = {
    matchStep: (step) => ({
      step: step.step,
      action: step.action,
      targetLabel: step.targetLabel,
      selectorType: 'getByTestId',
      selectorValue: 'submit-A',
      matchScore: 100,
      matchReason: 'Direct Test ID Match'
    })
  };

  const dsl = {
    testSuite: 'Concurrent Test',
    targetUrl: 'https://example.com',
    steps: [{ step: 1, action: 'assert_visible', targetLabel: 'Submit' }]
  };

  // Start A (blocks in goto), then start B (blocks in goto) on SAME singleton.
  const runA = extractor.extractCandidatesForSteps(dsl, mockMatcher, {
    launchBrowser: async (opts) => { launchLog.push({ id: 'A', opts }); return fakeA.browser; }
  });
  await new Promise((r) => setTimeout(r, 10));

  const runB = extractor.extractCandidatesForSteps(dsl, mockMatcher, {
    launchBrowser: async (opts) => { launchLog.push({ id: 'B', opts }); return fakeB.browser; }
  });
  await new Promise((r) => setTimeout(r, 10));

  // Finish A while B is STILL running! In the buggy singleton code, A's finally
  // would close B's browser instead of A's, crashing B on page.evaluate.
  gateA.resolve();
  const resA = await runA;
  ok('run A completes and closes its own context & browser',
    resA.length === 1 && fakeA.state.contextClosed && fakeA.state.browserClosed);
  ok('run B context & browser stay open while B is still active',
    !fakeB.state.contextClosed && !fakeB.state.browserClosed);

  // Now finish B: B must evaluate cleanly and close its own browser.
  gateB.resolve();
  const resB = await runB;
  ok('run B completes without Target closed error',
    resB.length === 1 && fakeB.state.pageEvaluated === true);
  ok('run B closes its own context & browser once',
    fakeB.state.contextCloseCount === 1 && fakeB.state.browserCloseCount === 1);
  ok('launchBrowser received --disable-dev-shm-usage for both calls',
    launchLog.every((l) => Array.isArray(l.opts.args) && l.opts.args.includes('--disable-dev-shm-usage')));

  console.log('\n[3] extractCandidates concurrency & error cleanup');
  const gateC = deferred();
  const fakeC = createFakeBrowser('C', { gotoGate: gateC });
  const fakeD = createFakeBrowser('D', { throwOnGoto: true });

  const runC = extractor.extractCandidates('https://example.com/c', {
    launchBrowser: async () => fakeC.browser
  });
  await new Promise((r) => setTimeout(r, 10));
  const candsD = await extractor.extractCandidates('https://example.com/d', {
    launchBrowser: async () => fakeD.browser
  });
  ok('D closes context & browser even when goto throws',
    Array.isArray(candsD) && fakeD.state.contextClosed && fakeD.state.browserClosed);
  ok('C stays open while D completes',
    !fakeC.state.contextClosed && !fakeC.state.browserClosed);

  gateC.resolve();
  const candsC = await runC;
  ok('C completes with extracted candidates and closes itself',
    candsC.length === 1 && fakeC.state.contextClosed && fakeC.state.browserClosed);

  console.log('\nALL DOM EXTRACTOR CONCURRENCY TESTS PASSED (' + passed + ' assertions)\n');
})().catch((e) => { console.error(e); process.exit(1); });
