/*
 * tester-lab - Non-LLM Automated Test Script Generator
 * Copyright (c) 2026 Imam Fahrudin
 *
 * SPDX-License-Identifier: LicenseRef-Proprietary-Commercial
 * Proprietary & Commercial License (All Rights Reserved).
 * See the LICENSE file in the project root for full license text.
 */
import fs from 'fs';
import path from 'path';
import Handlebars from 'handlebars';
import * as prettier from 'prettier';
import type { DSLConfig, ResolvedStep, GenerationResult } from '../types/index.js';

// Register Handlebars helper for equality check
Handlebars.registerHelper('eq', function (a: unknown, b: unknown) {
  return a === b;
});

// Concatenate arguments into one string (coercing Handlebars SafeStrings).
Handlebars.registerHelper('concat', function (...args: unknown[]) {
  // Last arg is the Handlebars options object; drop it.
  const parts = args.slice(0, -1).map((a) => (a == null ? '' : String(a)));
  return new Handlebars.SafeString(parts.join(''));
});

// US-36: wrap a page-rooted locator expression so it resolves inside the row
// that contains options.within. Emits a SafeString (raw code, not escaped).
// `base` is the runtime accessor the rebased expression hangs off ('maestro.scopedRow'
// for the TS template's maestro object, or 'scopedRow' for the JS template's helper fn).
Handlebars.registerHelper('scopedLoc', function (expr: unknown, within: unknown) {
  const inner = typeof expr === 'string' ? expr : String(expr ?? '');
  const marker = typeof within === 'string' ? within : (within == null ? '' : String(within));
  return new Handlebars.SafeString(buildScopedLocatorExpr(inner, marker));
});
Handlebars.registerHelper('scopedLocJs', function (expr: unknown, within: unknown) {
  const inner = typeof expr === 'string' ? expr : String(expr ?? '');
  const marker = typeof within === 'string' ? within : (within == null ? '' : String(within));
  return new Handlebars.SafeString(buildScopedLocatorExpr(inner, marker, 'scopedRow'));
});

// Register Handlebars helper for escaping regex special characters inside string literals
Handlebars.registerHelper('escapeRegex', function (str: unknown) {
  if (typeof str !== 'string') return '';
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\\\$&').replace(/'/g, "\\'");
});

// Coerce any templated value to a plain string (avoids [object Object]/undefined leaks)
function toStr(v: unknown): string {
  if (v === undefined || v === null) return '';
  return typeof v === 'string' ? v : String(v);
}

/**
 * Wrap a Playwright locator expression so it resolves only inside the row/card
 * that contains a unique marker text (US-36 / AC-36). Resolution is deferred to
 * run time via a runtime helper (`maestro.scopedRow`), so the row is matched by
 * identity, not position (AC-36.03).
 *
 * When `within` is empty/whitespace/absent, the inner expression is returned
 * unchanged (AC-36.06 — ordinary locator, no scoping).
 *
 * `innerExpr` must be a locator expression relative to a base, e.g.
 * "getByRole('button')" (note: NO leading "page."). The caller passes the
 * page-rooted form for the unscoped case and the base-relative form when a
 * scope is applied. To keep one call site, this function accepts a page-rooted
 * inner ("page.getByRole(...)") and rebases it onto the scoped row when needed.
 */
export function buildScopedLocatorExpr(innerExpr: string, within: string | null | undefined, base = 'maestro.scopedRow'): string {
  const marker = (within == null ? '' : String(within)).trim();
  if (!marker) return innerExpr;

  // Escape the marker for safe embedding inside a single-quoted JS string.
  const jsEscaped = marker
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');

  const scopeAccessor = base + "('" + jsEscaped + "').";
  // Rebase a page-rooted inner ("activePage.getByRole(...)" or the legacy
  // "page.getByRole(...)") onto the scoped row. The active-tab prefix is what the
  // templates now emit so popup handling can switch tabs; when a scope applies,
  // resolution happens inside the row helper instead, so the prefix is stripped.
  const rebased = innerExpr.replace(/^\s*(?:activePage|page)\./, scopeAccessor);
  // If the inner was not page-rooted, wrap defensively.
  if (rebased === innerExpr) {
    return base + "('" + jsEscaped + "').locator(" + JSON.stringify(innerExpr) + ')';
  }
  return rebased;
}

// Escape a value for safe embedding inside a single-quoted JavaScript/TypeScript string literal.
// Prevents string-literal breakout (code injection) in generated Playwright/Cypress scripts.
Handlebars.registerHelper('jsLit', function (str: unknown) {
  const escaped = toStr(str)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  return new Handlebars.SafeString(escaped);
});

// Escape a value for safe embedding inside a Python string literal (single or double quoted).
Handlebars.registerHelper('pyLit', function (str: unknown) {
  const escaped = toStr(str)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
  return new Handlebars.SafeString(escaped);
});

// Escape a value for safe embedding inside a Java double-quoted string literal.
Handlebars.registerHelper('jLit', function (str: unknown) {
  const escaped = toStr(str)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t');
  return new Handlebars.SafeString(escaped);
});

// Escape a value for safe embedding inside a Groovy single-quoted string literal (Katalon).
Handlebars.registerHelper('kLit', function (str: unknown) {
  const escaped = toStr(str)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
  return new Handlebars.SafeString(escaped);
});

// Convert delay value to seconds for Katalon WebUI.delay(seconds).
Handlebars.registerHelper('kDelay', function (str: unknown) {
  const num = Number(toStr(str));
  if (isNaN(num) || num <= 0) return '1';
  const secs = num >= 1000 ? Math.max(1, Math.round(num / 1000)) : Math.max(1, Math.round(num));
  return String(secs);
});

// Sanitize a value for a Robot Framework cell: strip line breaks and collapse the
// 2+ space separator so injected text cannot spill into extra keywords/arguments.
Handlebars.registerHelper('rfText', function (str: unknown) {
  const cleaned = toStr(str)
    .replace(/[\r\n]+/g, ' ')
    .replace(/\t/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim();
  return new Handlebars.SafeString(cleaned);
});

export class CodeGenerator {
  /**
   * Transpile resolved steps & DSL config into formatted test script code
   */
  public async generateScript(
    config: DSLConfig,
    resolvedSteps: ResolvedStep[]
  ): Promise<GenerationResult> {
    const framework = config.framework || 'playwright';
    const language = config.language || 'typescript';

    let templateFileName = 'playwright-ts.hbs';
    if ((framework as string) === 'cypress') {
      templateFileName = 'cypress-js.hbs';
    } else if ((framework as string) === 'selenium') {
      // Selenium defaults to Python; language 'java' selects the TestNG template.
      templateFileName = language === 'java' ? 'selenium-java.hbs' : 'selenium-py.hbs';
    } else if ((framework as string) === 'robotframework') {
      templateFileName = 'robot-rf.hbs';
    } else if ((framework as string) === 'katalon') {
      templateFileName = 'katalon-groovy.hbs';
    } else if (language === 'javascript') {
      templateFileName = 'playwright-js.hbs';
    }

    // Find template file path: prefer __dirname-based path (reliable regardless of cwd),
    // then fallback to process.cwd()-based paths
    let templatePath = path.join(__dirname, '..', 'templates', templateFileName);
    if (!fs.existsSync(templatePath)) {
      templatePath = path.join(process.cwd(), 'src', 'templates', templateFileName);
    }
    if (!fs.existsSync(templatePath)) {
      templatePath = path.join(process.cwd(), 'dist', 'templates', templateFileName);
    }

    let templateSource: string;
    try {
      templateSource = fs.readFileSync(templatePath, 'utf-8');
    } catch {
      // Fallback inline Playwright TS template
      templateSource = `import { test, expect } from '@playwright/test';

test('{{jsLit testSuite}}', async ({ page }) => {
  await page.goto('{{jsLit targetUrl}}');
  await page.waitForLoadState('networkidle');

  {{#each resolvedSteps}}
  // Step {{step}}: {{description}}
  {{#if (eq action "fill")}}
  await page.{{selectorType}}('{{jsLit selectorValue}}').fill('{{jsLit value}}');
  {{/if}}
  {{#if (eq action "click")}}
  await page.{{selectorType}}('{{jsLit selectorValue}}').click();
  {{/if}}
  {{#if (eq action "assert_url")}}
  await expect(page).toHaveURL(new RegExp('{{escapeRegex selectorValue}}'));
  {{/if}}
  {{#if (eq action "assert_text")}}
  await expect(page.{{selectorType}}('{{jsLit selectorValue}}')).toContainText('{{jsLit expected}}');
  {{/if}}
  {{/each}}
});`;
    }

    const needsRobustHelper = resolvedSteps.some(step => 
      (step.action === 'fill' || step.action === 'select') && 
      step.selectorType === 'locator' && 
      !!step.targetLabel
    );

    const template = Handlebars.compile(templateSource);
    const testTimeout = process.env.PLAYWRIGHT_TIMEOUT ? parseInt(process.env.PLAYWRIGHT_TIMEOUT, 10) : 120000;
    
    const sanitizedTestSuite = config.testSuite.replace(/[^a-zA-Z0-9]/g, '');
    // A valid Java class name cannot be empty or start with a digit.
    const javaClassName = /^[A-Za-z]/.test(sanitizedTestSuite)
      ? sanitizedTestSuite
      : `Test${sanitizedTestSuite}`;

    const rawCode = template({
      testSuite: config.testSuite,
      sanitizedTestSuite,
      javaClassName,
      targetUrl: config.targetUrl,
      viewport: config.viewport,
      resolvedSteps,
      needsRobustHelper,
      testTimeout
    });

    let formattedCode = rawCode;
    if (['playwright', 'cypress'].includes(framework)) {
      try {
        formattedCode = await prettier.format(rawCode, {
          parser: language === 'javascript' || framework === 'cypress' ? 'babel' : 'typescript',
          singleQuote: true,
          trailingComma: 'none',
          printWidth: 100
        });
      } catch (err: unknown) {
        console.warn('Prettier formatting warning:', (err as Error).message || err);
      }
    }

    const warnings: string[] = [];
    const logs: string[] = [];

    resolvedSteps.forEach((step) => {
      if (step.warning) {
        warnings.push(`Step ${step.step}: ${step.warning}`);
      }
      logs.push(
        `Step ${step.step} (${step.action}): Matched '${step.targetLabel || step.expected}' via ${step.selectorType}('${step.selectorValue}') with score ${step.matchScore}`
      );
    });

    return {
      success: true,
      code: formattedCode,
      resolvedSteps,
      warnings,
      logs
    };
  }

  /**
   * Save generated code to file system
   */
  public async saveToFile(filePath: string, code: string): Promise<void> {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(filePath, code, 'utf-8');
  }
}
