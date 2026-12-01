/*
 * tester-lab - Non-LLM Automated Test Script Generator
 * Copyright (c) 2026 Imam Fahrudin
 *
 * SPDX-License-Identifier: LicenseRef-Proprietary-Commercial
 * Proprietary & Commercial License (All Rights Reserved).
 * See the LICENSE file in the project root for full license text.
 */
export type DSLAction = 
  | 'fill' 
  | 'click' 
  | 'select' 
  | 'check' 
  | 'uncheck'
  | 'upload'
  | 'assert_text'
  | 'assert_url'
  | 'assert_visible'
  | 'assert_value'
  | 'wait';

export interface StepOptions {
  timeout?: number;
  force?: boolean;
  iframeSelector?: string;
  exact?: boolean;
  /** US-36: scope the target to the row/card containing this marker text. */
  within?: string;
}

export interface DSLStep {
  step: number;
  action: DSLAction;
  targetLabel?: string;
  value?: string;
  expected?: string;
  description?: string;
  options?: StepOptions;
}

export interface DSLConfig {
  testSuite: string;
  targetUrl: string;
  framework?: 'playwright' | 'cypress' | 'selenium' | 'robotframework' | 'katalon';
  language?: 'typescript' | 'javascript' | 'python' | 'robot' | 'java' | 'groovy';
  viewport?: {
    width: number;
    height: number;
  };
  steps: DSLStep[];
}

export interface DOMElementCandidate {
  index: number;
  tagName: string;
  id: string;
  name: string;
  testId: string;
  placeholder: string;
  ariaLabel: string;
  innerText: string;
  labelText: string;
  hasDirectLabel: boolean;
  role: string;
  type: string;
  href?: string;
  value?: string;
  isVisible: boolean;
  isInIframe: boolean;
  iframeSelector?: string;
  boundingBox?: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

export type SelectorType =
  | 'getByTestId'
  | 'getByLabel'
  | 'getByRole'
  | 'getByPlaceholder'
  | 'getByText'
  | 'locator'
  | 'pageText'
  | 'url';

export interface ScoredCandidate {
  candidate: DOMElementCandidate;
  score: number;
  matchReason: string;
}

export interface ResolvedStep {
  step: number;
  action: DSLAction;
  targetLabel?: string;
  value?: string;
  expected?: string;
  description?: string;
  selectorType: SelectorType;
  selectorValue: string;
  roleName?: string;
  matchScore: number;
  matchReason?: string;
  matchedCandidate?: DOMElementCandidate;
  candidatesRank?: ScoredCandidate[];
  warning?: string;
  options?: StepOptions;
}

export interface GenerationOptions {
  outPath?: string;
  dryRun?: boolean;
  formatCode?: boolean;
}

export interface GenerationResult {
  success: boolean;
  code: string;
  resolvedSteps: ResolvedStep[];
  warnings: string[];
  logs: string[];
  dryRunPassed?: boolean;
  dryRunError?: string;
}

export interface DryRunResult {
  success: boolean;
  error?: string;
  durationMs: number;
  selfHealed?: boolean;
  healedCode?: string;
  healedSteps?: {
    stepNumber: number;
    oldSelector: string;
    newSelector: string;
  }[];
}

export interface TestRunOptions {
  code: string;
  mode?: 'headless' | 'headed';
  framework?: 'playwright';
  language?: 'typescript' | 'javascript';
}

export interface TestRunResult {
  success: boolean;
  logs: string;
  error?: string;
  durationMs: number;
}
