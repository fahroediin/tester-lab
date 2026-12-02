/*
 * tester-lab - Non-LLM Automated Test Script Generator
 * Copyright (c) 2026 Imam Fahrudin
 *
 * SPDX-License-Identifier: LicenseRef-Proprietary-Commercial
 * Proprietary & Commercial License (All Rights Reserved).
 * See the LICENSE file in the project root for full license text.
 */
import { chromium } from 'playwright';
import type { Browser, BrowserContext, Page } from 'playwright';
import type { DOMElementCandidate, DSLConfig, DSLStep, ResolvedStep } from '../types/index.js';
import { HeuristicMatcher } from '../matcher/heuristic-matcher.js';
import { extractCandidatesFromPage } from './dom-candidate-extractor.js';
import { isCheckboxStateError } from './checkbox-fallback.js';
import { scopeFor } from '../server/services/scope-helper.js';
import { assertSafeRunnerUrl, resolveAndAssertSafeUrl } from '../security/url-guard.js';
import { isRunnerPrivateNetworkAllowed, RUNNER_CHROMIUM_ARGS } from '../security/runner-sandbox-config.js';

export const CHROMIUM_LAUNCH_ARGS: readonly string[] = [...RUNNER_CHROMIUM_ARGS];

export interface ChromiumLaunchOptions {
  headless: boolean;
  args: string[];
}

/** Build Chromium launch options hardened for containers with small /dev/shm. */
export function buildChromiumLaunchOptions(headless: boolean = true): ChromiumLaunchOptions {
  return {
    headless,
    args: [...CHROMIUM_LAUNCH_ARGS]
  };
}

export interface ExtractorOptions {
  headless?: boolean;
  viewport?: { width: number; height: number };
  timeoutMs?: number;
  /** Optional browser launcher override for isolated concurrency testing. */
  launchBrowser?: (options: ChromiumLaunchOptions) => Promise<Browser>;
}

export interface StepExtractionResult {
  step: DSLStep;
  candidates: DOMElementCandidate[];
  resolvedStep: ResolvedStep;
}

export class DOMExtractor {
  /**
   * Run a crawler callback inside a per-call isolated Browser + BrowserContext.
   * No browser reference is stored on `this`, making DOMExtractor safe for
   * parallel reuse across concurrent workers.
   */
  private async withIsolatedPage<T>(
    options: ExtractorOptions,
    viewportOverride: { width: number; height: number } | undefined,
    fn: (page: Page) => Promise<T>
  ): Promise<T> {
    const headless = options.headless ?? true;
    const viewport = viewportOverride || options.viewport || { width: 1280, height: 720 };
    const launch = options.launchBrowser || ((opts: ChromiumLaunchOptions) => chromium.launch(opts));

    const browser = await launch(buildChromiumLaunchOptions(headless));
    let context: BrowserContext | null = null;
    try {
      context = await browser.newContext({ viewport });
      const allowPrivate = isRunnerPrivateNetworkAllowed();
      if (typeof (context as unknown as { route?: unknown }).route === 'function') {
        await context.route('**/*', (route) => {
          const reqUrl = route.request().url();
          if (reqUrl === 'about:blank' || (!route.request().isNavigationRequest() && (reqUrl.startsWith('data:') || reqUrl.startsWith('blob:')))) {
            return route.continue();
          }
          const check = assertSafeRunnerUrl(reqUrl, allowPrivate);
          return check.ok ? route.continue() : route.abort('blockedbyclient');
        });
      }
      const page = await context.newPage();
      return await fn(page);
    } finally {
      if (context) {
        try { await context.close(); } catch { /* ignore cleanup failure */ }
      }
      try { await browser.close(); } catch { /* ignore cleanup failure */ }
    }
  }

  private async navigateAndWarmUp(page: Page, url: string, warnContext: string): Promise<void> {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
    await page.waitForLoadState('networkidle', { timeout: 1000 }).catch(() => {});
    await page.waitForSelector('input, button, form, a', { timeout: 2000 }).catch((e: unknown) => {
      console.warn(warnContext, (e as Error).message || e);
    });
  }

  private async safeExtractCandidates(page: Page): Promise<DOMElementCandidate[]> {
    await page.waitForLoadState('domcontentloaded', { timeout: 3000 }).catch(() => {});
    try {
      return await extractCandidatesFromPage(page);
    } catch (err: unknown) {
      const msg = (err as Error)?.message || '';
      if (msg.includes('Execution context was destroyed') || msg.includes('navigat')) {
        await page.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => {});
        return await extractCandidatesFromPage(page);
      }
      throw err;
    }
  }

  public async extractCandidates(
    url: string,
    options: ExtractorOptions = {}
  ): Promise<DOMElementCandidate[]> {
    const safety = await resolveAndAssertSafeUrl(url, { allowPrivateNetwork: isRunnerPrivateNetworkAllowed() });
    if (!safety.ok) {
      throw new Error(`Target URL rejected: ${safety.reason}`);
    }
    return this.withIsolatedPage(options, undefined, async (page) => {
      await this.navigateAndWarmUp(page, url, '[Crawler] Wait for selector timed out:');
      return await this.safeExtractCandidates(page);
    });
  }

  /**
   * Interactive multi-step crawler: Executes steps on crawler page to transition DOM states.
   */
  public async extractCandidatesForSteps(
    config: DSLConfig,
    matcher: HeuristicMatcher,
    options: ExtractorOptions = {}
  ): Promise<StepExtractionResult[]> {
    const safety = await resolveAndAssertSafeUrl(config.targetUrl, { allowPrivateNetwork: isRunnerPrivateNetworkAllowed() });
    if (!safety.ok) {
      throw new Error(`Target URL rejected: ${safety.reason}`);
    }
    return this.withIsolatedPage(options, config.viewport, async (page) => {
      const results: StepExtractionResult[] = [];
      await this.navigateAndWarmUp(page, config.targetUrl, '[Crawler] Wait for selector timed out during step execution:');

      for (const step of config.steps) {
        const currentCandidates = await this.safeExtractCandidates(page);
        const resolved = matcher.matchStep(step, currentCandidates, page.url());

        results.push({
          step,
          candidates: currentCandidates,
          resolvedStep: resolved
        });

        // Perform action on crawler page to transition DOM state for subsequent steps.
        // Use resolved.action (auto-corrected by matcher) instead of step.action (original DSL).
        const effectiveAction = resolved.action;

        if (effectiveAction === 'wait') {
          const waitTime = parseInt(step.value || '1000', 10);
          await page.waitForTimeout(waitTime);
        } else if (resolved.matchScore > 0 && ['fill', 'click', 'select', 'check', 'uncheck', 'upload'].includes(effectiveAction)) {
          try {
            await this.performActionOnPage(page, { ...step, action: effectiveAction }, resolved);
            if (effectiveAction === 'click') {
              await page.waitForTimeout(1000);
            } else {
              await page.waitForTimeout(100);
            }
          } catch (err: unknown) {
            console.warn(`[Crawler] Step ${step.step} state execution warning:`, (err as Error).message || err);
          }
        }
      }

      return results;
    });
  }

  private async performActionOnPage(page: Page, step: DSLStep, resolved: ResolvedStep): Promise<void> {
    const type = resolved.selectorType;
    const val = resolved.selectorValue;

    const build = (root: Page | import('playwright').Locator) => {
      if (type === 'getByTestId') return root.getByTestId(val);
      if (type === 'getByLabel') return root.getByLabel(val);
      if (type === 'getByRole') return root.getByRole(val as Parameters<Page['getByRole']>[0], { name: resolved.roleName });
      if (type === 'getByPlaceholder') return root.getByPlaceholder(val);
      if (type === 'getByText') return root.getByText(val);
      return root.locator(val);
    };
    const marker = step.options?.within;
    const locator = (marker && String(marker).trim())
      ? scopeFor(page, String(marker).trim(), build)
      : build(page).first();

    if (step.action === 'fill' && step.value) {
      await locator.fill('');
      await locator.pressSequentially(step.value, { delay: 50, timeout: 5000 });
    } else if (step.action === 'click') {
      try {
        await locator.click({ force: true, timeout: 8000 });
      } catch (e: unknown) {
        if (step.targetLabel) {
          await page.locator(`text="${step.targetLabel}"`).first().click({ force: true, timeout: 4000 });
        } else {
          throw e;
        }
      }
      await page.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => {});
      await page.waitForTimeout(500);
    } else if (step.action === 'select' && step.value) {
      const tagName = await locator.evaluate(el => el.tagName.toLowerCase()).catch(() => '');
      if (tagName === 'select') {
        await locator.selectOption(step.value, { force: true, timeout: 5000 });
      } else {
        console.warn(`[Crawler] Step ${step.step}: Auto-fallback from selectOption to fill (element is <${tagName}>, not <select>)`);
        await locator.fill(step.value, { force: true, timeout: 5000 });
      }
    } else if (step.action === 'check') {
      try {
        await locator.check({ force: true, timeout: 5000 });
      } catch (err: unknown) {
        if (isCheckboxStateError((err as Error)?.message)) {
          await locator.first().click({ force: true, timeout: 5000 });
        } else {
          throw err;
        }
      }
    } else if (step.action === 'uncheck') {
      try {
        await locator.uncheck({ force: true, timeout: 5000 });
      } catch (err: unknown) {
        if (isCheckboxStateError((err as Error)?.message)) {
          await locator.first().click({ force: true, timeout: 5000 });
        } else {
          throw err;
        }
      }
    } else if ((step.action as string) === 'upload' && step.value) {
      await locator.setInputFiles(step.value, { timeout: 5000 }).catch((e: unknown) => {
        console.warn('[Crawler] File upload failed:', (e as Error).message);
      });
    }
  }
}
