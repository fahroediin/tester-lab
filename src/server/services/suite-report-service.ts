/*
 * tester-lab - Suite-level run report (POC).
 * Turns a RunSuiteResult into a Suite -> Scenario -> Step report document and
 * renders it to standalone HTML. No user stories or acceptance criteria: the
 * POC reports what each scenario did, not coverage of any criterion.
 */
import type { RunSuiteResult, ScenarioResult, StepDetail } from './run-suite-service.js';
import type { StoryRunGroup } from '../story-store.js';

export interface SuiteReportStep {
  step: number;
  description: string;
  status: StepDetail['status'];
  screenshotUrl?: string;
}

export interface SuiteReportScenario {
  id: string;
  name: string;
  status: ScenarioResult['status'];
  testCaseId?: string | null;
  storyId?: string;
  storyCode?: string;
  storyTitle?: string;
  acId?: string | null;
  acCode?: string;
  acDescription?: string;
  reason?: string;
  error?: string;
  screenshotUrl?: string;
  stepShots?: { step: number; url: string }[];
  steps: SuiteReportStep[];
}

export interface SuiteReportTotals {
  total: number;
  passed: number;
  failed: number;
  skipped: number;
}

export interface SuiteReport {
  projectName?: string;
  suiteName: string;
  targetUrl?: string;
  jobStatus: RunSuiteResult['jobStatus'];
  generatedAt: string;
  totals: SuiteReportTotals;
  storyGroups?: StoryRunGroup[];
  scenarios: SuiteReportScenario[];
}

interface BuildOptions {
  projectName?: string;
  suiteName: string;
  targetUrl?: string;
  generatedAt?: string;
  storyGroups?: StoryRunGroup[];
}

function totalsFrom(results: ScenarioResult[]): SuiteReportTotals {
  return {
    total: results.length,
    passed: results.filter((r) => r.status === 'SUCCESS').length,
    failed: results.filter((r) => r.status === 'FAILED').length,
    skipped: results.filter((r) => r.status === 'SKIPPED').length
  };
}

export function buildSuiteReport(run: RunSuiteResult, options: BuildOptions): SuiteReport {
  const results = Array.isArray(run.results) ? run.results : [];
  const projectName = options.projectName || run.projectName;
  const storyGroups = options.storyGroups !== undefined ? options.storyGroups : run.storyGroups;
  return {
    ...(projectName ? { projectName } : {}),
    suiteName: options.suiteName,
    targetUrl: options.targetUrl,
    jobStatus: run.jobStatus,
    generatedAt: options.generatedAt || new Date().toISOString(),
    totals: totalsFrom(results),
    ...(Array.isArray(storyGroups) ? { storyGroups } : {}),
    scenarios: results.map((r) => {
      const shotByStep = new Map((r.stepShots || []).map((s) => [s.step, s.url]));
      return {
        id: r.id,
        name: r.name,
        status: r.status,
        ...(r.testCaseId ? { testCaseId: r.testCaseId } : {}),
        ...(r.storyId !== undefined ? { storyId: r.storyId } : {}),
        ...(r.storyCode !== undefined ? { storyCode: r.storyCode } : {}),
        ...(r.storyTitle !== undefined ? { storyTitle: r.storyTitle } : {}),
        ...(r.acId ? { acId: r.acId } : {}),
        ...(r.acCode !== undefined ? { acCode: r.acCode } : {}),
        ...(r.acDescription !== undefined ? { acDescription: r.acDescription } : {}),
        reason: r.reason,
        error: r.error,
        screenshotUrl: r.screenshotUrl,
        stepShots: r.stepShots,
        steps: (r.steps || []).map((s) => ({
          step: s.step,
          description: s.description,
          status: s.status,
          screenshotUrl: shotByStep.get(s.step)
        }))
      };
    })
  };
}

export type EmbeddedImages = Map<string, string>;

function esc(value: string | null | undefined = ''): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function scenarioPill(status: SuiteReportScenario['status']): string {
  if (status === 'SUCCESS') return 'p-pass';
  if (status === 'FAILED') return 'p-fail';
  return 'p-skip';
}

function stepPill(status: SuiteReportStep['status']): string {
  if (status === 'OK') return 'p-pass';
  if (status === 'FAILED') return 'p-fail';
  return 'p-skip';
}

function evidenceCell(url: string | undefined, images: EmbeddedImages): string {
  if (!url) return '<span class="note">&mdash;</span>';
  const embedded = images.get(url);
  if (embedded) return `<img class="shot" src="${embedded}" alt="evidence">`;
  return '<span class="note">Screenshot omitted to keep this export within its size limit</span>';
}

function stepRows(scenario: SuiteReportScenario, images: EmbeddedImages): string {
  const steps = scenario.steps;
  if (steps.length === 0) {
    return '<tr><td colspan="4" class="note">No per-step detail was recorded for this scenario.</td></tr>';
  }
  return steps
    .map((s) => {
      const label = s.status === 'OK' ? 'Pass' : s.status === 'FAILED' ? 'Fail' : 'Pending';
      return `<tr>
        <td class="mono">${s.step}</td>
        <td>${esc(s.description || '&mdash;')}</td>
        <td><span class="pill ${stepPill(s.status)}">${label}</span></td>
        <td class="ev">${evidenceCell(s.screenshotUrl, images)}</td>
      </tr>`;
    })
    .join('');
}

function scenarioBlock(scenario: SuiteReportScenario, images: EmbeddedImages): string {
  const failure = scenario.error
    ? `<div class="err"><div class="t">Failure</div><pre>${esc(scenario.error)}</pre></div>`
    : '';
  const skip = scenario.status === 'SKIPPED' && scenario.reason
    ? `<div class="note">Skipped: ${esc(scenario.reason)}</div>`
    : '';
  const anyStepShot = scenario.steps.some((s) => s.screenshotUrl);
  // Show the scenario-level snapshot only when steps carry none of their own,
  // so the report does not repeat the same picture.
  const shot = scenario.status !== 'SKIPPED' && !anyStepShot
    ? `<div class="evidence">${evidenceCell(scenario.screenshotUrl, images)}</div>`
    : '';
  const tcBadge = scenario.testCaseId
    ? `<span class="tag-pill tc">${esc(scenario.testCaseId)}</span>`
    : '';
  return `<section class="scenario">
    <div class="scenario-head">
      <span class="pill ${scenarioPill(scenario.status)}">${esc(scenario.status)}</span>
      ${tcBadge}
      <h3>${esc(scenario.name)}</h3>
    </div>
    ${skip}${failure}
    <table class="steps">
      <thead><tr><th>#</th><th>Step</th><th>Status</th><th>Evidence</th></tr></thead>
      <tbody>${stepRows(scenario, images)}</tbody>
    </table>
    ${shot}
  </section>`;
}

function hierarchicalReportBody(report: SuiteReport, images: EmbeddedImages): string {
  const groups = Array.isArray(report.storyGroups) ? report.storyGroups : [];
  if (groups.length === 0) {
    return report.scenarios.map((s) => scenarioBlock(s, images)).join('');
  }

  const usedIndices = new Set<number>();
  const findScenarioForAc = (acId: string, scenarioName: string | null): SuiteReportScenario | undefined => {
    for (let i = 0; i < report.scenarios.length; i++) {
      if (usedIndices.has(i)) continue;
      const sc = report.scenarios[i];
      if (!sc) continue;
      if (sc.acId === acId || (scenarioName && sc.name === scenarioName && !sc.acId)) {
        usedIndices.add(i);
        return sc;
      }
    }
    return undefined;
  };

  const storySections = groups.map((story) => {
    const codeTag = story.storyCode ? `<span class="tag-pill story">${esc(story.storyCode)}</span>` : '';
    const criteria = Array.isArray(story.criteria) ? story.criteria : [];
    const criteriaHtml = criteria.length === 0
      ? '<div class="note" style="padding:8px 0;">Belum ada Acceptance Criteria pada User Story ini.</div>'
      : criteria.map((ac) => {
          const acTag = ac.acCode ? `<span class="tag-pill ac">${esc(ac.acCode)}</span>` : '';
          const matchedScenario = findScenarioForAc(ac.acId, ac.scenarioName);
          const bodyHtml = matchedScenario
            ? scenarioBlock(matchedScenario, images)
            : '<div class="ac-missing note">Belum ada scenario</div>';
          return `<div class="ac-section">
            <div class="ac-head">${acTag}<span class="ac-desc">${esc(ac.acDescription)}</span></div>
            ${bodyHtml}
          </div>`;
        }).join('');

    return `<section class="story-section">
      <div class="story-head">${codeTag}<h2>${esc(story.storyTitle)}</h2></div>
      ${criteriaHtml}
    </section>`;
  }).join('');

  const unlinked = report.scenarios.filter((_, idx) => !usedIndices.has(idx));
  const unlinkedHtml = unlinked.length > 0
    ? `<section class="story-section unlinked">
        <div class="story-head"><span class="tag-pill">Tanpa AC</span><h2>Skenario Tanpa Acceptance Criteria</h2></div>
        ${unlinked.map((s) => scenarioBlock(s, images)).join('')}
      </section>`
    : '';

  return storySections + unlinkedHtml;
}

export function renderSuiteReportHtml(report: SuiteReport, images: EmbeddedImages = new Map()): string {
  const t = report.totals;
  const headingPrefix = report.projectName ? `${esc(report.projectName)} &rsaquo; ` : '';
  const bodySections = hierarchicalReportBody(report, images);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Suite Report &mdash; ${report.projectName ? `${esc(report.projectName)} / ` : ''}${esc(report.suiteName)}</title>
<style>
  :root { --pass:#1a7f37; --fail:#cf222e; --skip:#6e7781; --ink:#1f2328; --muted:#656d76; --line:#d0d7de; --soft:#f6f8fa; --accent:#0969da; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, Segoe UI, Roboto, sans-serif; color: var(--ink); margin: 0; padding: 32px; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  .sub { color: var(--muted); font-size: 13px; margin-bottom: 20px; }
  .totals { display: flex; gap: 12px; margin-bottom: 24px; flex-wrap: wrap; }
  .tile { border: 1px solid var(--line); border-radius: 8px; padding: 10px 16px; min-width: 84px; }
  .tile .n { font-size: 20px; font-weight: 600; }
  .tile .l { font-size: 11px; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; }
  .pill { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; color: #fff; }
  .p-pass { background: var(--pass); } .p-fail { background: var(--fail); } .p-skip { background: var(--skip); }
  .tag-pill { display: inline-block; padding: 2px 8px; border-radius: 6px; font-size: 11px; font-weight: 600; font-family: ui-monospace, Menlo, monospace; background: var(--soft); border: 1px solid var(--line); color: var(--ink); }
  .tag-pill.story { background: #ddf4ff; border-color: #54aeff; color: #0550ae; }
  .tag-pill.ac { background: #fff8c5; border-color: #d4a72c; color: #7d4e00; }
  .tag-pill.tc { background: #f3e8ff; border-color: #c084fc; color: #6b21a8; }
  .story-section { border: 1px solid var(--line); border-radius: 10px; padding: 16px; margin-bottom: 20px; background: #fff; }
  .story-head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; padding-bottom: 10px; border-bottom: 1px solid var(--line); }
  .story-head h2 { font-size: 16px; margin: 0; }
  .ac-section { border-left: 3px solid var(--line); padding-left: 12px; margin: 12px 0; }
  .ac-head { display: flex; align-items: baseline; gap: 8px; margin-bottom: 8px; flex-wrap: wrap; }
  .ac-desc { font-size: 13.5px; font-weight: 500; color: var(--ink); }
  .ac-missing { padding: 8px 12px; background: var(--soft); border: 1px dashed var(--line); border-radius: 6px; font-style: italic; }
  .scenario { border: 1px solid var(--line); border-radius: 8px; padding: 16px; margin-bottom: 16px; break-inside: avoid; }
  .scenario-head { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; flex-wrap: wrap; }
  .scenario-head h3 { font-size: 15px; margin: 0; }
  table.steps { width: 100%; border-collapse: collapse; font-size: 13px; margin: 8px 0; }
  table.steps th, table.steps td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--line); }
  table.steps th { color: var(--muted); font-weight: 500; font-size: 11px; text-transform: uppercase; }
  .mono { font-family: ui-monospace, Menlo, monospace; }
  .note { color: var(--muted); font-size: 12px; }
  .err { background: #fff8f8; border: 1px solid #ffcfcf; border-radius: 6px; padding: 8px 10px; margin: 8px 0; }
  .err .t { color: var(--fail); font-weight: 600; font-size: 12px; margin-bottom: 4px; }
  .err pre { margin: 0; white-space: pre-wrap; font-size: 12px; }
  .evidence { margin-top: 8px; }
  .shot { max-width: 100%; border: 1px solid var(--line); border-radius: 6px; cursor: zoom-in; }
  td.ev { width: 200px; }
  td.ev .shot { max-width: 180px; }
  #lightbox { display: none; position: fixed; inset: 0; z-index: 9999; background: rgba(0,0,0,0.85); align-items: center; justify-content: center; cursor: zoom-out; }
  #lightbox.on { display: flex; }
  #lightbox img { max-width: 96vw; max-height: 96vh; box-shadow: 0 8px 40px rgba(0,0,0,0.5); }
</style>
</head>
<body>
  <h1>Suite Report &mdash; ${headingPrefix}${esc(report.suiteName)}</h1>
  <div class="sub">
    Status <span class="pill ${scenarioPill(report.jobStatus === 'PASSED' ? 'SUCCESS' : report.jobStatus === 'FAILED' ? 'FAILED' : 'SKIPPED')}">${esc(report.jobStatus)}</span>
    &nbsp;&middot;&nbsp; ${esc(report.generatedAt)}${report.targetUrl ? ` &middot; ${esc(report.targetUrl)}` : ''}
  </div>
  <div class="totals">
    <div class="tile"><div class="n">${t.total}</div><div class="l">Total</div></div>
    <div class="tile"><div class="n">${t.passed}</div><div class="l">Passed</div></div>
    <div class="tile"><div class="n">${t.failed}</div><div class="l">Failed</div></div>
    <div class="tile"><div class="n">${t.skipped}</div><div class="l">Skipped</div></div>
  </div>
  ${bodySections}
  <div id="lightbox"><img alt="evidence"></div>
  <script>
    (function () {
      var box = document.getElementById('lightbox');
      var big = box.querySelector('img');
      document.addEventListener('click', function (e) {
        var t = e.target;
        if (t && t.classList && t.classList.contains('shot')) {
          big.src = t.src;
          box.classList.add('on');
        } else if (box.classList.contains('on')) {
          box.classList.remove('on');
          big.src = '';
        }
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && box.classList.contains('on')) {
          box.classList.remove('on');
          big.src = '';
        }
      });
    })();
  </script>
</body>
</html>`;
}
