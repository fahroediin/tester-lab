/*
 * tester-lab - Non-LLM Automated Test Script Generator
 * Copyright (c) 2026 Imam Fahrudin
 *
 * SPDX-License-Identifier: LicenseRef-Proprietary-Commercial
 * Proprietary & Commercial License (All Rights Reserved).
 * See the LICENSE file in the project root for full license text.
 */
/**
 * Runtime Sandbox Configuration for Playwright Test Runners
 *
 * Generates the security preamble injected into temporary Playwright config
 * files for both run-test/run-suite and dry-run, isolating worker Node fetch
 * and Chromium navigations/requests against local files and SSRF targets.
 */

export const RUNNER_CHROMIUM_ARGS = [
  '--disable-dev-shm-usage',
  '--host-resolver-rules=MAP metadata.google.internal ~NOTFOUND,MAP metadata.goog ~NOTFOUND'
];

export function isRunnerPrivateNetworkAllowed(): boolean {
  return process.env.RUNNER_ALLOW_PRIVATE_NETWORK === 'true';
}

/**
 * Emit self-contained TS/JS guard code executed inside Playwright workers before
 * any test spec runs. Never relies on runtime imports from dist/ or host env vars.
 */
export function buildRunnerSandboxPreamble(allowPrivateNetwork = isRunnerPrivateNetworkAllowed()): string {
  return `
const __tlAllowPrivateNetwork = ${allowPrivateNetwork ? 'true' : 'false'};
const __tlInWorker = process.argv.some((a) => a.includes('workerProcess')) || process.env.TEST_WORKER_INDEX !== undefined;

function __tlAssertSafeUrl(target: string, isSubresource = false): void {
  if (!target || target === 'about:blank') return;
  if (isSubresource && (target.startsWith('data:') || target.startsWith('blob:'))) return;
  let p: URL;
  try { p = new URL(target); } catch { return; }
  if (p.protocol !== 'http:' && p.protocol !== 'https:') {
    throw new Error('[SECURITY] Blocked unsafe protocol in test runner: ' + p.protocol);
  }
  let h = p.hostname.toLowerCase();
  if (h.startsWith('[') && h.endsWith(']')) h = h.slice(1, -1);
  if (h === 'metadata.google.internal' || h === 'metadata.goog' || h === '100.100.100.200' || h.startsWith('fe80')) {
    throw new Error('[SECURITY] Blocked metadata host in test runner: ' + h);
  }
  const parseV4 = (ip: string): number[] | null => {
    const parts = ip.split('.');
    if (parts.length !== 4) return null;
    const octs: number[] = [];
    for (const s of parts) {
      if (!/^\\d{1,3}$/.test(s)) return null;
      const n = Number(s);
      if (n < 0 || n > 255) return null;
      octs.push(n);
    }
    return octs;
  };
  let v4 = parseV4(h);
  if (!v4) {
    const m = h.match(/::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (m && m[1] && m[2]) {
      const hi = parseInt(m[1], 16), lo = parseInt(m[2], 16);
      v4 = [(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff];
    } else {
      const dm = h.match(/(\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3})$/);
      if (dm && dm[1]) v4 = parseV4(dm[1]);
    }
  }
  if (v4 && v4[0] === 169 && v4[1] === 254) {
    throw new Error('[SECURITY] Blocked link-local/metadata IP in test runner: ' + h);
  }
  if (!__tlAllowPrivateNetwork) {
    if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || h === '::1' || h === '::' || h.startsWith('fc') || h.startsWith('fd')) {
      throw new Error('[SECURITY] Blocked internal host in test runner: ' + h + ' (set RUNNER_ALLOW_PRIVATE_NETWORK=true for authorized internal targets)');
    }
    if (v4) {
      const [a, b] = v4 as [number, number, number, number];
      if (a === 0 || a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0 && v4[2] === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224) {
        throw new Error('[SECURITY] Blocked private IP in test runner: ' + h + ' (set RUNNER_ALLOW_PRIVATE_NETWORK=true for authorized internal targets)');
      }
    }
  }
}

if (__tlInWorker) {
  try {
    Object.defineProperty(globalThis, 'fetch', {
      value: () => Promise.reject(new Error('[SECURITY] Direct Node fetch() is disabled inside test runner')),
      writable: false,
      configurable: false
    });
  } catch { /* ignore if already non-configurable */ }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const pw = require('@playwright/test') as Record<string, unknown>;
    const guardPageProto = (page: Record<string, unknown>) => {
      const pProto = Object.getPrototypeOf(page);
      if (pProto && !pProto.__tlPageGuarded) {
        pProto.__tlPageGuarded = true;
        const origGoto = pProto.goto as (...a: unknown[]) => unknown;
        pProto.goto = function (u: string, opts?: unknown) {
          __tlAssertSafeUrl(u, false);
          return origGoto.call(this, u, opts);
        };
      }
      if (typeof (page as { mainFrame?: () => unknown }).mainFrame === 'function') {
        const frame = (page as { mainFrame: () => Record<string, unknown> }).mainFrame();
        const fProto = Object.getPrototypeOf(frame);
        if (fProto && !fProto.__tlFrameGuarded) {
          fProto.__tlFrameGuarded = true;
          const origF = fProto.goto as (...a: unknown[]) => unknown;
          fProto.goto = function (u: string, opts?: unknown) {
            __tlAssertSafeUrl(u, false);
            return origF.call(this, u, opts);
          };
        }
      }
    };
    const guardRequestObj = (reqObj: unknown) => {
      if (!reqObj || typeof reqObj !== 'object') return;
      const rProto = Object.getPrototypeOf(reqObj);
      if (!rProto || rProto.__tlReqGuarded) return;
      rProto.__tlReqGuarded = true;
      for (const m of ['fetch', 'get', 'post', 'put', 'delete', 'patch', 'head']) {
        if (typeof rProto[m] === 'function') {
          const orig = rProto[m];
          rProto[m] = function (urlOrReq: unknown, ...rest: unknown[]) {
            if (typeof urlOrReq === 'string') __tlAssertSafeUrl(urlOrReq, false);
            return orig.call(this, urlOrReq, ...rest);
          };
        }
      }
    };
    const attachContextGuard = async (ctx: Record<string, unknown>) => {
      const routeHandler = (route: { request: () => { url: () => string; isNavigationRequest: () => boolean }; continue: () => unknown; abort: (r?: string) => unknown }) => {
        try {
          __tlAssertSafeUrl(route.request().url(), !route.request().isNavigationRequest());
          return route.continue();
        } catch {
          return route.abort('blockedbyclient');
        }
      };
      await (ctx as { route: (p: string, h: unknown) => Promise<void> }).route('**/*', routeHandler);
      const cProto = Object.getPrototypeOf(ctx);
      if (cProto && !cProto.__tlCtxGuarded) {
        cProto.__tlCtxGuarded = true;
        const origNewPage = cProto.newPage as (...a: unknown[]) => Promise<Record<string, unknown>>;
        cProto.newPage = async function (...a: unknown[]) {
          const p = await origNewPage.apply(this, a);
          guardPageProto(p);
          return p;
        };
        const origUnrouteAll = cProto.unrouteAll as (...a: unknown[]) => Promise<void>;
        if (typeof origUnrouteAll === 'function') {
          cProto.unrouteAll = async function (...a: unknown[]) {
            await origUnrouteAll.apply(this, a);
            await (this as { route: (p: string, h: unknown) => Promise<void> }).route('**/*', routeHandler);
          };
        }
      }
      guardRequestObj((ctx as { request?: unknown }).request);
    };
    for (const key of ['chromium', 'firefox', 'webkit']) {
      const bt = pw[key];
      if (!bt || typeof bt !== 'object') continue;
      const btProto = Object.getPrototypeOf(bt);
      if (!btProto || btProto.__tlBtGuarded) continue;
      btProto.__tlBtGuarded = true;
      const origLaunch = btProto.launch as (...a: unknown[]) => Promise<Record<string, unknown>>;
      btProto.launch = async function (...a: unknown[]) {
        const b = await origLaunch.apply(this, a);
        const bProto = Object.getPrototypeOf(b);
        if (bProto && !bProto.__tlBGuarded) {
          bProto.__tlBGuarded = true;
          const origNc = bProto.newContext as (...ca: unknown[]) => Promise<Record<string, unknown>>;
          bProto.newContext = async function (...ca: unknown[]) {
            const c = await origNc.apply(this, ca);
            await attachContextGuard(c);
            return c;
          };
        }
        return b;
      };
      const origLp = btProto.launchPersistentContext as (...a: unknown[]) => Promise<Record<string, unknown>>;
      if (typeof origLp === 'function') {
        btProto.launchPersistentContext = async function (...a: unknown[]) {
          const c = await origLp.apply(this, a);
          await attachContextGuard(c);
          return c;
        };
      }
    }
    const pwReq = pw.request;
    if (pwReq && typeof pwReq === 'object') {
      const rqProto = Object.getPrototypeOf(pwReq);
      if (rqProto && !rqProto.__tlApiReqGuarded) {
        rqProto.__tlApiReqGuarded = true;
        const origNewCtx = rqProto.newContext as (...a: unknown[]) => Promise<unknown>;
        rqProto.newContext = async function (...a: unknown[]) {
          const ctx = await origNewCtx.apply(this, a);
          guardRequestObj(ctx);
          return ctx;
        };
      }
    }
  } catch { /* ignore if @playwright/test not loaded */ }
}
`;
}

export interface PlaywrightConfigRenderOptions {
  testFileName: string;
  timeout: number;
  headless: boolean;
  video?: 'on' | 'off';
  screenshot?: 'only-on-failure';
  outputDir?: string;
  slowMo?: number;
  allowPrivateNetwork?: boolean;
}

/** Render a temporary Playwright config with the worker sandbox preamble. */
export function renderSandboxedPlaywrightConfig(opts: PlaywrightConfigRenderOptions): string {
  const lines = [
    `  testDir: '.',`,
    `  testMatch: '${opts.testFileName}',`,
    ...(opts.outputDir ? [`  outputDir: '${opts.outputDir}',`] : []),
    `  timeout: ${opts.timeout},`,
    `  use: {`,
    `    headless: ${opts.headless},`,
    ...(opts.video ? [`    video: '${opts.video}',`] : []),
    ...(opts.screenshot ? [`    screenshot: '${opts.screenshot}',`] : []),
    `    launchOptions: {`,
    ...(typeof opts.slowMo === 'number' ? [`      slowMo: ${opts.slowMo},`] : []),
    `      args: ${JSON.stringify(RUNNER_CHROMIUM_ARGS)}`,
    `    },`,
    `    viewport: { width: 1280, height: 720 },`,
    `  },`
  ];
  return `\nimport { defineConfig } from '@playwright/test';\n${buildRunnerSandboxPreamble(opts.allowPrivateNetwork)}\nexport default defineConfig({\n${lines.join('\n')}\n});\n`;
}
