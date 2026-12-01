#!/usr/bin/env node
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
import yaml from 'js-yaml';
import { Command } from 'commander';
import { TestScriptGenerator } from '../index.js';
import { DOMExtractor } from '../crawler/dom-extractor.js';

interface GenerateCliOptions {
  config: string;
  out?: string;
  dryRun?: boolean;
}

interface InspectCliOptions {
  url: string;
}

const program = new Command();

program
  .name('test-gen')
  .description('Non-LLM Rule & Heuristic Based Automated Test Script Generator')
  .version('1.1.0');

program
  .command('generate')
  .description('Generate Playwright test script from business rule JSON/YAML DSL')
  .requiredOption('-c, --config <path>', 'Path to JSON/YAML DSL configuration file')
  .option('-o, --out <path>', 'Path to output generated test spec file (e.g. ./tests/login.spec.ts)')
  .option('-d, --dry-run', 'Execute dry-run validation after code generation', false)
  .action(async (options: GenerateCliOptions) => {
    try {
      const configPath = path.resolve(options.config);
      if (!fs.existsSync(configPath)) {
        console.error(`[ERROR] Config file not found at ${configPath}`);
        process.exit(1);
      }

      const rawContent = fs.readFileSync(configPath, 'utf-8');
      const isYaml = configPath.endsWith('.yaml') || configPath.endsWith('.yml');
      const dslInput = isYaml ? yaml.load(rawContent) : JSON.parse(rawContent);

      const generator = new TestScriptGenerator();
      const result = await generator.generate(dslInput, {
        outPath: options.out ? path.resolve(options.out) : undefined,
        dryRun: options.dryRun
      });

      if (!result.success) {
        console.error('\n[ERROR] Generation Failed with Errors:');
        result.warnings.forEach((w) => console.error(`  - ${w}`));
        process.exit(1);
      }

      console.log('\n================ GENERATION SUMMARY ================');
      result.logs.forEach((log) => console.log(`[PASS] ${log}`));

      if (result.warnings.length > 0) {
        console.log('\n[WARNING] Warnings:');
        result.warnings.forEach((w) => console.warn(`  [WARN] ${w}`));
      }

      if (options.dryRun) {
        console.log('\n================ DRY-RUN RESULT ================');
        if (result.dryRunPassed) {
          console.log('[PASS] Dry-Run Verification Passed!');
        } else {
          console.error(`[ERROR] Dry-Run Verification Failed: ${result.dryRunError}`);
        }
      }

      console.log('\n================ GENERATED CODE ================');
      console.log(result.code);
    } catch (err: unknown) {
      const error = err as Error;
      console.error('\n[ERROR] Fatal CLI Error:', error.message || error);
      process.exit(1);
    }
  });

program
  .command('inspect')
  .description('Inspect interactive DOM element candidates from target URL')
  .requiredOption('-u, --url <url>', 'Target webpage URL')
  .action(async (options: InspectCliOptions) => {
    try {
      console.log(`Inspecting DOM elements for URL: ${options.url}...`);
      const extractor = new DOMExtractor();
      const candidates = await extractor.extractCandidates(options.url);
      console.log(`\nFound ${candidates.length} interactive candidate elements:\n`);
      console.dir(candidates, { depth: null, colors: true });
    } catch (err: unknown) {
      const error = err as Error;
      console.error('\n[ERROR] Fatal CLI Error:', error.message || error);
      process.exit(1);
    }
  });

program.parse(process.argv);
