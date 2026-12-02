/*
 * Security regression checks (CODING_STANDARD §8.1).
 * Pure-function tests — no network / Supabase required.
 * Run: node scripts/security-checks.js   (after `npm run build`)
 */
'use strict';
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'http://localhost';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'dummy';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { sanitizeCode } = require('../dist/security/code-sanitizer.js');
const { CodeGenerator } = require('../dist/generator/code-generator.js');
const { assertSafeProxyUrl, assertSafeRunnerUrl, isValidHttpUrl } = require('../dist/security/url-guard.js');
const { validateDSL } = require('../dist/validator/dsl-validator.js');
const { toVideoStoragePath } = require('../dist/server/lib/storage-url.js');
const { checkRunnerSupport, RUNNER_NON_PLAYWRIGHT_MESSAGE } = require('../dist/security/runner-guard.js');
const { validateCodeEdit, resolveSuiteOnProjectMove } = require('../dist/server/services/history-edit-service.js');
const { checkRegistrationConflict, EMAIL_TAKEN_MESSAGE, USERNAME_TAKEN_MESSAGE } = require('../dist/server/services/registration-service.js');
const { reduceRecorderStep } = require('../dist/server/services/recorder-dedupe.js');
const { testRoutes } = require('../dist/server/routes/test-routes.js');
const { runScenariosWithProgress } = require('../dist/server/services/run-suite-service.js');
const { executePlaywrightTest } = require('../dist/server/services/test-runner-service.js');

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, 'FAILED: ' + name);
  passed++;
  console.log('  ✓ ' + name);
}

(async () => {
  console.log('\n[1] code-sanitizer blocks dangerous patterns');
  ok('blocks process.env', !sanitizeCode('const x = process.env.SECRET;').safe);
  ok('blocks process["env"] bracket', !sanitizeCode("const x = process['env'];").safe);
  ok('blocks require(child_process)', !sanitizeCode("require('child_process')").safe);
  ok('blocks require(fs)', !sanitizeCode("const fs = require('fs');").safe);
  ok('blocks dynamic import()', !sanitizeCode("await import('child_process')").safe);
  ok('blocks import from fs', !sanitizeCode("import { readFileSync } from 'fs';").safe);
  ok('blocks eval', !sanitizeCode('eval("1+1")').safe);
  ok('blocks globalThis', !sanitizeCode('globalThis.process').safe);
  ok('blocks .constructor', !sanitizeCode("({}).constructor").safe);
  ok('blocks require via template literal', !sanitizeCode('require(`child_process`)').safe);
  ok('allows @playwright import', sanitizeCode("import { test, expect } from '@playwright/test';\nawait page.goto('https://x');").safe);
  ok('allows require(@playwright)', sanitizeCode("const { test } = require('@playwright/test');").safe);

  console.log('\n[2] code-generator escapes injected DSL values (no breakout)');
  const gen = new CodeGenerator();
  const parsesOk = (code) => { try { new Function(code); return true; } catch (_) { return false; } };

  // (a) Pure-JS Playwright output must still parse as valid JS after an injection attempt.
  const jsInject = "x'); await page.evaluate(() => alert(1)); ('";
  const cfgJs = { testSuite: "S'); danger(); ('", targetUrl: 'https://example.com', framework: 'playwright', language: 'javascript' };
  const stepsJs = [{ step: 1, action: 'fill', selectorType: 'getByTestId', selectorValue: 'email', value: jsInject, targetLabel: 'Email', matchScore: 100 }];
  const resJs = await gen.generateScript(cfgJs, stepsJs);
  ok('generated JS parses (no syntax breakout)', parsesOk(resJs.code));
  ok('generated JS is sanitizer-safe', sanitizeCode(resJs.code).safe);

  // (b) Selenium output is NOT prettier-processed, so raw escaping is directly observable.
  const pyInject = '");import os;os.system("id");("';
  const cfgPy = { testSuite: 'T', targetUrl: 'https://example.com', framework: 'selenium', language: 'python' };
  const stepsPy = [{ step: 1, action: 'fill', selectorType: 'locator', selectorValue: '#x', value: pyInject, targetLabel: 'x', matchScore: 50 }];
  const resPy = await gen.generateScript(cfgPy, stepsPy);
  ok('python value quotes are escaped', resPy.code.includes('\\"'));
  ok('python has no raw breakout sequence', !resPy.code.includes('");import os;os.system("id");("'));

  console.log('\n[3] dangerous payload in DSL value is caught by dry-run sanitizer');
  const steps2 = [{ step: 1, action: 'fill', selectorType: 'getByTestId', selectorValue: 'x', value: 'require("child_process").execSync("id")', targetLabel: 'x', matchScore: 100 }];
  const res2 = await gen.generateScript(cfgJs, steps2);
  ok('generated code with require payload is flagged unsafe', !sanitizeCode(res2.code).safe);

  console.log('\n[4] SSRF url-guard');
  ok('allows public host', assertSafeProxyUrl('https://example.com/x').ok === true);
  ok('blocks localhost', assertSafeProxyUrl('http://localhost:3000').ok === false);
  ok('blocks 127.0.0.1', assertSafeProxyUrl('http://127.0.0.1/').ok === false);
  ok('blocks cloud metadata 169.254.169.254', assertSafeProxyUrl('http://169.254.169.254/latest/').ok === false);
  ok('blocks 10.x private', assertSafeProxyUrl('http://10.1.2.3/').ok === false);
  ok('blocks 192.168.x private', assertSafeProxyUrl('http://192.168.0.5/').ok === false);
  ok('blocks 172.16.x private', assertSafeProxyUrl('http://172.16.5.5/').ok === false);
  ok('blocks ipv6 loopback ::1', assertSafeProxyUrl('http://[::1]/').ok === false);
  // IPv6-mapped IPv4: Node compresses the embedded v4 to hex in URL.hostname
  // (e.g. [::ffff:7f00:1]), so a decimal-only match misses it. These must still
  // be rejected — they resolve to loopback / cloud-metadata (AC-09.03).
  ok('blocks ipv6-mapped loopback (dotted)', assertSafeProxyUrl('http://[::ffff:127.0.0.1]:3000/').ok === false);
  ok('blocks ipv6-mapped loopback (hex)', assertSafeProxyUrl('http://[::ffff:7f00:1]/').ok === false);
  ok('blocks ipv6-mapped cloud metadata (hex)', assertSafeProxyUrl('http://[::ffff:a9fe:a9fe]/latest/meta-data/').ok === false);
  ok('blocks file protocol', assertSafeProxyUrl('file:///etc/passwd').ok === false);
  ok('isValidHttpUrl rejects ftp', isValidHttpUrl('ftp://x') === false);

  console.log('\n[5] DSL validator enforces http(s) targetUrl');
  ok('rejects non-URL targetUrl', validateDSL({ testSuite: 'T', targetUrl: "'); danger();", steps: [{ step: 1, action: 'click', targetLabel: 'x' }] }).valid === false);
  ok('rejects javascript: targetUrl', validateDSL({ testSuite: 'T', targetUrl: 'javascript:alert(1)', steps: [{ step: 1, action: 'click', targetLabel: 'x' }] }).valid === false);
  ok('accepts valid http URL', validateDSL({ testSuite: 'T', targetUrl: 'https://example.com', steps: [{ step: 1, action: 'click', targetLabel: 'x' }] }).valid === true);
  ok('assert_url accepts value (engine reads expected||value)', validateDSL({ testSuite: 'T', targetUrl: 'https://example.com', steps: [{ step: 1, action: 'assert_url', targetLabel: '', value: '/dashboard' }] }).valid === true);
  ok('assert_url still rejected without value AND expected', validateDSL({ testSuite: 'T', targetUrl: 'https://example.com', steps: [{ step: 1, action: 'assert_url', targetLabel: '' }] }).valid === false);

  console.log('\n[6] video storage path normalization');
  ok('new path passthrough', toVideoStoragePath('user123/run_9.webm') === 'user123/run_9.webm');
  ok('legacy public URL -> path', toVideoStoragePath('https://p.supabase.co/storage/v1/object/public/test-videos/user123/run_9.webm') === 'user123/run_9.webm');

  console.log('\n[7] normal (benign) generation still works — no over-escaping regression');
  const okCfg = { testSuite: 'Login Flow', targetUrl: 'https://example.com/login', framework: 'playwright', language: 'javascript' };
  const okSteps = [
    { step: 1, action: 'fill', selectorType: 'getByTestId', selectorValue: 'email', value: 'john@example.com', targetLabel: 'Email', matchScore: 100 },
    { step: 2, action: 'click', selectorType: 'getByRole', selectorValue: 'button', roleName: 'Sign In', targetLabel: 'Sign In', matchScore: 88 }
  ];
  const okRes = await gen.generateScript(okCfg, okSteps);
  ok('benign value preserved verbatim', okRes.code.includes('john@example.com'));
  ok('benign output parses & is safe', parsesOk(okRes.code) && sanitizeCode(okRes.code).safe);
  const apos = await gen.generateScript(okCfg, [{ step: 1, action: 'fill', selectorType: 'getByTestId', selectorValue: 'name', value: "O'Brien", targetLabel: 'Name', matchScore: 100 }]);
  ok("value with apostrophe stays safe & valid", parsesOk(apos.code) && sanitizeCode(apos.code).safe);

  console.log('\n[8] AC-14.10 & AC-14.11 non-Playwright runner guard');
  ok('allows Playwright TS', checkRunnerSupport({ framework: 'playwright', language: 'typescript', code: "await page.goto('x');" }).allowed === true);
  ok('allows Playwright JS', checkRunnerSupport({ framework: 'playwright', language: 'javascript', code: "const { test } = require('@playwright/test');" }).allowed === true);
  ok('blocks Katalon framework', checkRunnerSupport({ framework: 'katalon', language: 'groovy' }).allowed === false);
  ok('blocks Groovy language', checkRunnerSupport({ language: 'groovy' }).allowed === false);
  ok('blocks Cypress framework', checkRunnerSupport({ framework: 'cypress', language: 'javascript' }).allowed === false);
  ok('blocks Selenium framework', checkRunnerSupport({ framework: 'selenium', language: 'python' }).allowed === false);
  ok('blocks Robot framework', checkRunnerSupport({ framework: 'robotframework', language: 'robot' }).allowed === false);
  ok('blocks code with Katalon imports', checkRunnerSupport({ code: "import com.kms.katalon.core.model.FailureHandling" }).allowed === false);
  ok('blocks code with Selenium imports', checkRunnerSupport({ code: "from selenium import webdriver" }).allowed === false);
  ok('guard reason mentions only Playwright runs on server', checkRunnerSupport({ framework: 'katalon' }).reason === RUNNER_NON_PLAYWRIGHT_MESSAGE);

  console.log('\n[9] history edit-code guard (PATCH /history/:id/code)');
  // Empty / non-string code is rejected.
  ok('rejects empty code', validateCodeEdit('').ok === false);
  ok('rejects whitespace-only code', validateCodeEdit('   \n  ').ok === false);
  ok('rejects non-string code', validateCodeEdit(undefined).ok === false);
  ok('rejects non-string code (number)', validateCodeEdit(42).ok === false);
  // Dangerous edits are blocked by the sanitizer, on the same rules as the run path.
  ok('blocks process.env edit', validateCodeEdit('const x = process.env.SECRET;').ok === false);
  ok('blocks child_process edit', validateCodeEdit("require('child_process').execSync('id')").ok === false);
  ok('blocks fs.readFileSync edit', validateCodeEdit("const fs = require('fs'); fs.readFileSync('/etc/passwd');").ok === false);
  ok('blocked edit surfaces violations', Array.isArray(validateCodeEdit('eval("1")').violations) && validateCodeEdit('eval("1")').violations.length > 0);
  // Benign edits pass — Playwright and non-Playwright alike (saving is not gated by the runner guard).
  ok('allows benign Playwright edit', validateCodeEdit("import { test, expect } from '@playwright/test';\nawait page.goto('https://x');").ok === true);
  ok('allows benign Selenium (non-Playwright) edit', validateCodeEdit("from selenium import webdriver\ndriver.get('https://x')").ok === true);
  ok('allows benign Katalon (non-Playwright) edit', validateCodeEdit("WebUI.openBrowser('')\nWebUI.navigateToUrl('https://x')").ok === true);
  ok('accepted edit returns the trimmed code', validateCodeEdit('  await page.goto("https://x");  ').code === 'await page.goto("https://x");');

  console.log('\n[10] move-to-project always clears suite membership');
  // Moving a scenario to the project level (/project endpoint) means it leaves
  // its suite, so Run Suite (which fetches by suite_id) no longer includes it.
  ok('same project (Unassigned in project) clears suite', resolveSuiteOnProjectMove() === null);
  ok('different project clears suite', resolveSuiteOnProjectMove() === null);
  ok('uncategorized (no project) clears suite', resolveSuiteOnProjectMove() === null);

  console.log('\n[11] registration conflict guard (POST /auth/register) — AC-01.04/01.12/01.13');
  // AC-01.04: username already taken is rejected with the username message.
  ok('existing username -> conflict', checkRegistrationConflict({ existingUsername: true, existingEmail: false }).conflict === true);
  ok('existing username -> username message', checkRegistrationConflict({ existingUsername: true, existingEmail: false }).error === USERNAME_TAKEN_MESSAGE);
  // AC-01.12: email already registered is rejected with the email message.
  ok('existing email -> conflict', checkRegistrationConflict({ existingUsername: false, existingEmail: true }).conflict === true);
  ok('existing email -> email message', checkRegistrationConflict({ existingUsername: false, existingEmail: true }).error === EMAIL_TAKEN_MESSAGE);
  // Username is checked first when both collide (stable, matches field order).
  ok('both taken -> username message wins', checkRegistrationConflict({ existingUsername: true, existingEmail: true }).error === USERNAME_TAKEN_MESSAGE);
  // No collision -> registration may proceed.
  ok('neither taken -> no conflict', checkRegistrationConflict({ existingUsername: false, existingEmail: false }).conflict === false);
  ok('no conflict carries no error', checkRegistrationConflict({ existingUsername: false, existingEmail: false }).error === undefined);
  // Messages are the exact AC strings.
  ok('email message matches AC-01.12 text', EMAIL_TAKEN_MESSAGE === 'Email is already registered. Please use another email or sign in.');

  console.log('\n[12] recorder step dedupe (AC-09.01 — satu aksi tak tercatat dobel)');
  // A step with a fresh stepId is accepted.
  {
    const b1 = reduceRecorderStep([], { stepId: 'a', action: 'click', targetLabel: 'Login' });
    ok('step baru diterima', b1.length === 1 && b1[0].action === 'click');
  }
  // The SAME stepId arriving again (second channel) is ignored — the core fix.
  {
    let b = reduceRecorderStep([], { stepId: 'a', action: 'click', targetLabel: 'Login' });
    b = reduceRecorderStep(b, { stepId: 'a', action: 'click', targetLabel: 'Login' });
    ok('stepId duplikat lintas-channel ditolak', b.length === 1);
  }
  // Clicks are deduped by id too (not only fill) — the bug the old merge missed.
  {
    let b = reduceRecorderStep([], { stepId: 'c1', action: 'click', targetLabel: 'Save' });
    b = reduceRecorderStep(b, { stepId: 'c1', action: 'click', targetLabel: 'Save' });
    ok('klik dobel (id sama) tak jadi dua langkah', b.length === 1);
  }
  // Two genuinely different clicks (different ids) are both kept.
  {
    let b = reduceRecorderStep([], { stepId: 'c1', action: 'click', targetLabel: 'Save' });
    b = reduceRecorderStep(b, { stepId: 'c2', action: 'click', targetLabel: 'Cancel' });
    ok('dua klik berbeda tetap tersimpan', b.length === 2);
  }
  // Consecutive fills on the same field still collapse into one (value updated).
  {
    let b = reduceRecorderStep([], { stepId: 'f1', action: 'fill', targetLabel: 'Email', value: 'a' });
    b = reduceRecorderStep(b, { stepId: 'f2', action: 'fill', targetLabel: 'Email', value: 'ab' });
    ok('fill berurutan field sama digabung', b.length === 1 && b[0].value === 'ab');
  }
  // Fill on a different field is a new step.
  {
    let b = reduceRecorderStep([], { stepId: 'f1', action: 'fill', targetLabel: 'Email', value: 'a' });
    b = reduceRecorderStep(b, { stepId: 'f2', action: 'fill', targetLabel: 'Password', value: 'x' });
    ok('fill field berbeda jadi langkah baru', b.length === 2);
  }
  // Missing/invalid payload is ignored (no crash, no push).
  ok('payload tanpa action diabaikan', reduceRecorderStep([], { stepId: 'z' }).length === 0);
  ok('payload null diabaikan', reduceRecorderStep([], null).length === 0);
  // A step WITHOUT a stepId still works (back-compat) — pushed, no dedupe by id.
  {
    let b = reduceRecorderStep([], { action: 'click', targetLabel: 'X' });
    b = reduceRecorderStep(b, { action: 'click', targetLabel: 'Y' });
    ok('step tanpa stepId tetap diproses', b.length === 2);
  }
  // Input is not mutated (pure): returns a new array.
  {
    const orig = [];
    const b = reduceRecorderStep(orig, { stepId: 'a', action: 'click', targetLabel: 'L' });
    ok('fungsi murni — array asal tak berubah', orig.length === 0 && b.length === 1);
  }

  console.log('\n[13] HTTP POST /generate-script blocks arbitrary outPath file write');
  {
    const genLayer = testRoutes.stack.find((l) => l.route && l.route.path === '/generate-script' && l.route.methods.post);
    const genHandler = genLayer.route.stack[genLayer.route.stack.length - 1].handle;
    const targetOut = path.join(os.tmpdir(), `tl-outpath-regression-${Date.now()}.ts`);
    if (fs.existsSync(targetOut)) fs.unlinkSync(targetOut);
    const req = {
      user: { id: 'u1', username: 'qa', role: 'user' },
      body: {
        projectId: 'p1',
        suiteId: 's1',
        outPath: targetOut,
        dsl: { testSuite: 'T', targetUrl: 'https://example.com', steps: [{ step: 1, action: 'click', targetLabel: 'Login' }] }
      }
    };
    const res = {
      statusCode: 200,
      body: null,
      status(c) { this.statusCode = c; return this; },
      json(b) { this.body = b; return this; }
    };
    await genHandler(req, res);
    ok('rejects outPath with HTTP 400', res.statusCode === 400 && res.body && res.body.success === false);
    ok('no file created on disk via outPath', !fs.existsSync(targetOut));
  }

  console.log('\n[14] AST code-sanitizer blocks obfuscated escapes and preserves generated Playwright scripts');
  {
    const attacks = [
      ['alias process identifier', 'const p = process; console.log(p);'],
      ['global bracket concatenation', 'const x = global["pro" + "cess"];'],
      ['computed constructor call', '[].filter["con" + "structor"]("return 1")();'],
      ['string literal constructor bracket', '(() => {})["constructor"]("return 1")();'],
      ['destructure constructor', 'const { constructor: C } = () => {};'],
      ['computed destructure', 'const { ["constructor"]: C } = () => {};'],
      ['Object.getPrototypeOf', 'const proto = Object.getPrototypeOf(() => {});'],
      ['Reflect.get bypass', 'Reflect.get({}, "constructor");'],
      ['aliased require', 'const r = require; r("fs");'],
      ['node:fs import', 'import * as fs from "node:fs";'],
      ['TS wrapper global bypass', 'const g = (global as unknown);'],
      ['Node global fetch SSRF', 'await fetch("http://127.0.0.1:3000/");'],
      ['string timer eval', 'setTimeout("console.log(1)", 0);'],
      ['file scheme goto literal', 'await page.goto("file:///etc/passwd");'],
      ['file scheme goto concat', 'await page.goto("fi" + "le:///etc/passwd");'],
      ['metadata IP goto', 'await page.goto("http://169.254.169.254/latest/meta-data/");'],
      ['malformed TS/JS payload', 'function ((( {']
    ];
    for (const [label, payload] of attacks) {
      ok('blocks ' + label, sanitizeCode(payload).safe === false);
    }

    // Full generated Playwright TS and JS scripts must pass strict AST check.
    for (const lang of ['typescript', 'javascript']) {
      const fullCfg = { testSuite: 'Full Flow', targetUrl: 'https://example.com', framework: 'playwright', language: lang, viewport: { width: 1280, height: 720 } };
      const fullSteps = [
        { step: 1, action: 'fill', selectorType: 'getByLabel', selectorValue: 'Email', value: 'user@example.com', targetLabel: 'Email', matchScore: 90 },
        { step: 2, action: 'click', selectorType: 'getByRole', selectorValue: 'button', roleName: 'Save', targetLabel: 'Save', matchScore: 88, options: { within: 'Row 1' } },
        { step: 3, action: 'assert_visible', selectorType: 'pageText', selectorValue: 'Saved', expected: 'Saved', targetLabel: 'Saved', matchScore: 70 },
        { step: 4, action: 'assert_value', selectorType: 'getByPlaceholder', selectorValue: 'Total', expected: '500', targetLabel: 'Total', matchScore: 80 },
        { step: 5, action: 'wait', selectorType: 'locator', selectorValue: '250', targetLabel: '', matchScore: 100 }
      ];
      const genOut = await gen.generateScript(fullCfg, fullSteps);
      ok('allows generated Playwright ' + lang + ' script', sanitizeCode(genOut.code).safe === true);
    }
  }

  console.log('\n[15] Runner URL guard & suite/executor defense-in-depth');
  {
    ok('runner blocks file:// protocol', assertSafeRunnerUrl('file:///etc/passwd', true).ok === false);
    ok('runner blocks metadata IP even with allowPrivateNetwork', assertSafeRunnerUrl('http://169.254.169.254/latest/meta-data/', true).ok === false);
    ok('runner blocks metadata hostname with allowPrivateNetwork', assertSafeRunnerUrl('http://metadata.google.internal/', true).ok === false);
    ok('runner blocks 127.0.0.1 by default', assertSafeRunnerUrl('http://127.0.0.1:3000/', false).ok === false);
    ok('runner allows 127.0.0.1 when allowPrivateNetwork=true', assertSafeRunnerUrl('http://127.0.0.1:3000/', true).ok === true);
    ok('runner allows public https target', assertSafeRunnerUrl('https://example.com/login', false).ok === true);

    let executedBypass = false;
    const suiteRes = await runScenariosWithProgress(
      [{ id: 'bad1', testSuite: 'Malicious Stored Scenario', generatedCode: 'const g = global;', language: 'typescript', framework: 'playwright' }],
      async () => { executedBypass = true; return { success: true }; }
    );
    ok('runScenariosWithProgress blocks stored unsafe code without executing', !executedBypass && suiteRes.results[0].status === 'FAILED');

    const directExec = await executePlaywrightTest({ code: 'const p = process;', userId: 'u1' });
    ok('executePlaywrightTest rejects unsafe code defensively', directExec.success === false && /security sanitizer/i.test(directExec.logs));
  }

  console.log('\nALL SECURITY CHECKS PASSED (' + passed + ' assertions)\n');
})().catch((e) => { console.error(e); process.exit(1); });
