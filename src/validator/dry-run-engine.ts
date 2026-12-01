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
import os from 'os';
import { execFile } from 'child_process';
import { promisify } from 'util';
import type { DryRunResult, ResolvedStep, DSLConfig, SelectorType } from '../types/index.js';
import { CodeGenerator } from '../generator/code-generator.js';
import { getSanitizedEnv } from '../security/sanitized-env.js';
import { sanitizeCode } from '../security/code-sanitizer.js';

const execFileAsync = promisify(execFile);

/** Resolve the project-local Playwright CLI binary. */
export function resolvePlaywrightBin(
  cwd: string = process.cwd(),
  platform: NodeJS.Platform = process.platform
): string {
  return path.join(cwd, 'node_modules', '.bin', platform === 'win32' ? 'playwright.cmd' : 'playwright');
}

/** Build CLI arguments using the spec basename (relative to tempDir cwd). */
export function buildDryRunArgs(testFileName: string): string[] {
  return ['test', testFileName, '--config=playwright.config.ts'];
}

/**
 * Build a minimal Playwright config for dry-run. Uses relative `testDir: '.'`
 * because Playwright 1.62+ fails to discover tests when given an absolute
 * temp path.
 */
export function buildDryRunPlaywrightConfig(testFileName: string): string {
  return `
import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: '.',
  testMatch: '${testFileName}',
  timeout: 60000,
  use: {
    headless: true,
    launchOptions: {
      args: ['--disable-dev-shm-usage']
    },
    viewport: { width: 1280, height: 720 },
  },
});
`;
}

async function runPlaywrightTest(tempDir: string, testFileName: string): Promise<{ stdout: string; stderr: string }> {
  return execFileAsync(resolvePlaywrightBin(), buildDryRunArgs(testFileName), {
    cwd: tempDir,
    shell: process.platform === 'win32',
    env: {
      ...getSanitizedEnv(),
      NODE_PATH: path.join(process.cwd(), 'node_modules')
    }
  });
}


export class DryRunEngine {
  private generator = new CodeGenerator();

  /**
   * Perform dry-run headless execution of generated test script
   */
  public async executeDryRun(
    config: DSLConfig,
    resolvedSteps: ResolvedStep[],
    code: string
  ): Promise<DryRunResult> {
    const startTime = Date.now();
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'playwright-dryrun-'));
    const testFileName = 'dryrun.spec.ts';
    const testFilePath = path.join(tempDir, testFileName);
    const configFilePath = path.join(tempDir, 'playwright.config.ts');

    // Create minimal Playwright config for dry run (relative testDir for 1.62+)
    const playwrightConfig = buildDryRunPlaywrightConfig(testFileName);

    // Helper to safely cleanup temp directory
    const cleanupTempDir = () => {
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch {}
    };

    // Defense-in-depth (CODING_STANDARD 6.5): never execute unsanitized code server-side
    const initialScan = sanitizeCode(code);
    if (!initialScan.safe) {
      cleanupTempDir();
      return {
        success: false,
        error: `Dry-run blocked by code sanitizer: ${initialScan.violations.join('; ')}`,
        durationMs: Date.now() - startTime
      };
    }

    try {
      fs.writeFileSync(testFilePath, code, 'utf-8');
      fs.writeFileSync(configFilePath, playwrightConfig, 'utf-8');

      // Run playwright test safely on generated script
      await runPlaywrightTest(tempDir, testFileName);

      const durationMs = Date.now() - startTime;
      cleanupTempDir();
      return {
        success: true,
        durationMs
      };
    } catch (error: unknown) {
      const err = error as { stdout?: string; stderr?: string; message?: string };
      const errorOutput = (err.stdout || '') + '\n' + (err.stderr || '');
      console.warn('Initial dry-run failed. Attempting Self-Healing Fallback Strategy...');

      // Attempt Self-Healing Strategy (tempDir is still alive here — NOT cleaned up yet)
      const healResult = await this.attemptSelfHealing(config, resolvedSteps, tempDir, configFilePath, errorOutput);
      
      // NOW cleanup temp directory, after self-healing is complete
      cleanupTempDir();

      if (healResult.success) {
        return {
          success: true,
          durationMs: Date.now() - startTime,
          selfHealed: true,
          healedSteps: healResult.healedSteps,
          healedCode: healResult.healedCode
        };
      }

      return {
        success: false,
        error: err.stderr || err.stdout || err.message || 'Dry run test execution failed',
        durationMs: Date.now() - startTime
      };
    }
  }

  /**
   * Self-healing rule: fallback to Rank 2 candidates if initial selector fails.
   * Returns the healed code string if successful so the caller can use the corrected script.
   */
  private async attemptSelfHealing(
    config: DSLConfig,
    resolvedSteps: ResolvedStep[],
    tempDir: string,
    configFilePath: string,
    errorOutput: string
  ): Promise<{ success: boolean; healedCode?: string; healedSteps?: { stepNumber: number; oldSelector: string; newSelector: string }[] }> {
    const healedStepsList: { stepNumber: number; oldSelector: string; newSelector: string }[] = [];
    const patchedSteps = [...resolvedSteps];

    // Find which step failed by parsing the console.log output
    const stepStarts = [...errorOutput.matchAll(/__STEP_START__ (\d+)/g)];
    const lastMatch = stepStarts[stepStarts.length - 1];
    const failedStepNumber = lastMatch && lastMatch[1] ? parseInt(lastMatch[1]) : -1;

    let healedAny = false;

    for (let i = 0; i < patchedSteps.length; i++) {
      const step = patchedSteps[i];
      // ONLY patch the step that actually failed!
      if (step && step.step === failedStepNumber && step.candidatesRank && step.candidatesRank.length > 1) {
        const rank2 = step.candidatesRank[1];
        if (!rank2) continue;
        const cand = rank2.candidate;

        const oldSelector = `${step.selectorType}('${step.selectorValue}')`;
        let newType = step.selectorType;
        let newValue = step.selectorValue;

        if (cand.testId) {
          newType = 'getByTestId';
          newValue = cand.testId;
        } else if (cand.labelText) {
          newType = 'getByLabel';
          newValue = cand.labelText;
        } else if (cand.placeholder) {
          newType = 'getByPlaceholder';
          newValue = cand.placeholder;
        } else if (cand.id) {
          newType = 'locator';
          newValue = `#${cand.id}`;
        } else if (cand.innerText) {
          newType = 'getByText';
          newValue = cand.innerText;
        }

        const newSelector = `${newType}('${newValue}')`;

        if (newSelector !== oldSelector) {
          patchedSteps[i] = {
            ...step,
            selectorType: newType as SelectorType,
            selectorValue: newValue,
            warning: `Self-Healed: Fallback to Rank 2 candidate (${rank2.matchReason})`
          } as ResolvedStep;

          healedStepsList.push({
            stepNumber: step.step,
            oldSelector,
            newSelector
          });
          healedAny = true;
        }
      }
    }

    if (!healedAny) {
      return { success: false };
    }

    const patchedResult = await this.generator.generateScript(config, patchedSteps);
    const patchedFileName = 'dryrun_healed.spec.ts';
    const patchedFilePath = path.join(tempDir, patchedFileName);

    // Sanitize the self-healed code as well before executing it
    if (!sanitizeCode(patchedResult.code).safe) {
      return { success: false };
    }

    try {
      fs.writeFileSync(patchedFilePath, patchedResult.code, 'utf-8');
      fs.writeFileSync(configFilePath, buildDryRunPlaywrightConfig(patchedFileName), 'utf-8');
      await runPlaywrightTest(tempDir, patchedFileName);
      return {
        success: true,
        healedCode: patchedResult.code,
        healedSteps: healedStepsList
      };
    } catch {
      return { success: false };
    }
  }
}
