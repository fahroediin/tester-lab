/*
 * Regression tests for Low-severity security and UX / accessibility fixes:
 * - No hardcoded AdminPassword123! fallback when ADMIN_PASSWORD is unset
 * - JWT_SECRET fails closed when NODE_ENV=production and JWT_SECRET is missing
 * - Admin self-deletion blocked on DELETE /api/v1/admin/users/:id
 * - GET /api/v1/config requires approved account (rejects pending/rejected)
 * - Landmarks (<main>), dialog ARIA + Escape/Tab focus trap, ARIA tablists,
 *   paired <label for=...>, focus-visible preservation, and dead legacy cleanup
 *
 * Run: node scripts/test-low-ux.js   (after `npm run build`)
 */
'use strict';
process.env.SUPABASE_URL = process.env.SUPABASE_URL || 'http://localhost';
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 'dummy';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-low-ux-secret';

const assert = require('assert');
const { spawnSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const path = require('path');
const Module = require('module');
const express = require('express');
const jwt = require('jsonwebtoken');

let passed = 0;
function ok(name, cond) {
  assert.ok(cond, 'FAILED: ' + name);
  passed++;
  console.log('  ✓ ' + name);
}

const root = process.cwd();
const P = (rel) => path.resolve(root, rel);

let adminSeedWriteCount = 0;
let deleteUserCalledCount = 0;

const stubUsers = {
  'admin-1': {
    id: 'admin-1',
    username: 'admin',
    email: 'admin@example.com',
    password_hash: '$2a$10$dummyhash',
    role: 'admin',
    status: 'approved',
    created_at: '2026-01-01T00:00:00.000Z'
  },
  'pending-1': {
    id: 'pending-1',
    username: 'penduser',
    email: 'pending@example.com',
    password_hash: '$2a$10$dummyhash',
    role: 'user',
    status: 'pending',
    created_at: '2026-01-01T00:00:00.000Z'
  },
  'user-1': {
    id: 'user-1',
    username: 'approveduser',
    email: 'approved@example.com',
    password_hash: '$2a$10$dummyhash',
    role: 'user',
    status: 'approved',
    created_at: '2026-01-01T00:00:00.000Z'
  }
};

function makeStubSupabase() {
  const resultFor = (table, col, val) => ({
    maybeSingle: async () => ({
      data: table === 'users' && col === 'id' ? (stubUsers[val] ? { ...stubUsers[val] } : null) : null,
      error: null
    }),
    single: async () => ({
      data: table === 'users' && col === 'id' ? (stubUsers[val] ? { ...stubUsers[val] } : null) : null,
      error: table === 'users' && col === 'id' && stubUsers[val] ? null : { message: 'Not found' }
    })
  });
  return {
    from: (table) => ({
      select: () => ({
        eq: (col, val) => ({ ...resultFor(table, col, val), limit: () => resultFor(table, col, val) }),
        or: () => ({ limit: () => ({ single: async () => ({ data: null, error: null }) }) }),
        ilike: () => ({ limit: () => ({ single: async () => ({ data: null, error: null }) }) }),
        single: async () => ({
          data: table === 'app_config' ? { sample_test_suite: 'Demo', sample_target_url: 'https://example.com', sample_steps: [] } : null,
          error: null
        })
      }),
      upsert: async () => { adminSeedWriteCount++; return { error: null }; },
      update: () => ({ eq: async () => { adminSeedWriteCount++; return { error: null }; } }),
      insert: async () => ({ error: null }),
      delete: () => ({ eq: async () => { deleteUserCalledCount++; return { error: null }; } })
    })
  };
}

const realLoad = Module._load;
const resolved = (req, parent) => { try { return Module._resolveFilename(req, parent); } catch { return req; } };
Module._load = function (request, parent, isMain) {
  if (resolved(request, parent) === P('dist/server/supabase-client.js')) {
    return { supabase: makeStubSupabase() };
  }
  return realLoad.apply(this, arguments);
};

const { JWT_SECRET } = require(P('dist/server/auth-middleware.js'));
const { ensureAdminUser } = require(P('dist/server/auth-store.js'));
const { clearAllAuthCaches } = require(P('dist/server/lib/auth-cache.js'));
const { adminRoutes } = require(P('dist/server/routes/admin-routes.js'));
const { configRoutes } = require(P('dist/server/routes/config-routes.js'));

Module._load = realLoad;

(async () => {
  console.log('\n[1] Low security fixes (admin password seed, JWT_SECRET production guard, self-delete, /config approval)');
  {
    const prevAdminPass = process.env.ADMIN_PASSWORD;
    delete process.env.ADMIN_PASSWORD;
    adminSeedWriteCount = 0;
    await ensureAdminUser();
    ok('ensureAdminUser skips seeding when ADMIN_PASSWORD unset', adminSeedWriteCount === 0);
    if (prevAdminPass !== undefined) process.env.ADMIN_PASSWORD = prevAdminPass;

    const authStoreSrc = fs.readFileSync(P('src/server/auth-store.ts'), 'utf8');
    ok('no hardcoded AdminPassword123! fallback in auth-store.ts', !authStoreSrc.includes('AdminPassword123!'));

    const prodCheckEnv = {
      ...process.env,
      NODE_ENV: 'production'
    };
    delete prodCheckEnv.JWT_SECRET;
    delete prodCheckEnv.DOTENV_CONFIG_PATH;
    const prodChild = spawnSync(
      process.execPath,
      ['-e', `require(${JSON.stringify(P('dist/server/auth-middleware.js'))})`],
      { env: prodCheckEnv, cwd: require('os').tmpdir(), encoding: 'utf8' }
    );
    ok(
      'auth-middleware fails closed in production when JWT_SECRET missing',
      prodChild.status !== 0 && (prodChild.stderr || '').includes('JWT_SECRET')
    );

    clearAllAuthCaches();
    const app = express();
    app.use(express.json());
    app.use('/api/v1/admin', adminRoutes);
    app.use('/api/v1/config', configRoutes);

    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    try {
      const adminJwt = jwt.sign({ userId: 'admin-1', role: 'admin', status: 'approved' }, JWT_SECRET);
      const pendingJwt = jwt.sign({ userId: 'pending-1', role: 'user', status: 'pending' }, JWT_SECRET);
      const approvedJwt = jwt.sign({ userId: 'user-1', role: 'user', status: 'approved' }, JWT_SECRET);

      const selfDel = await fetch(`${base}/api/v1/admin/users/admin-1`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminJwt}` }
      });
      ok('admin cannot delete own account (400)', selfDel.status === 400 && deleteUserCalledCount === 0);

      const pendingCfg = await fetch(`${base}/api/v1/config`, {
        headers: { Authorization: `Bearer ${pendingJwt}` }
      });
      ok('GET /api/v1/config rejects pending user (403)', pendingCfg.status === 403);

      const approvedCfg = await fetch(`${base}/api/v1/config`, {
        headers: { Authorization: `Bearer ${approvedJwt}` }
      });
      ok('GET /api/v1/config allows approved user (200)', approvedCfg.status === 200);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }

  console.log('\n[2] UX & Accessibility fixes across HTML, CSS, and app.js');
  {
    const indexHtml = fs.readFileSync(P('public/index.html'), 'utf8');
    const adminHtml = fs.readFileSync(P('public/admin.html'), 'utf8');
    const landingHtml = fs.readFileSync(P('public/landing.html'), 'utf8');
    const portfolioHtml = fs.readFileSync(P('public/portfolio.html'), 'utf8');
    const styleCss = fs.readFileSync(P('public/css/style.css'), 'utf8');
    const appJs = fs.readFileSync(P('public/js/app.js'), 'utf8');

    ok('all primary pages have a <main> landmark', [indexHtml, adminHtml, landingHtml, portfolioHtml].every((h) => /<main\b/i.test(h)));

    const modalIds = ['feedbackModal', 'recorderModal', 'createFolderModal', 'createSuiteModal', 'historyDetailModal'];
    ok(
      'all 5 modals in index.html have role="dialog", aria-modal, and aria-labelledby',
      modalIds.every((id) => new RegExp(`id="${id}"[^>]*role="dialog"[^>]*aria-modal="true"[^>]*aria-labelledby="${id}Title"`).test(indexHtml)) &&
      modalIds.every((id) => indexHtml.includes(`id="${id}Title"`))
    );

    const closeBtnMatches = indexHtml.match(/<button[^>]*class="modal-close"[^>]*>/g) || [];
    ok(
      'all modal close buttons have type="button" and aria-label',
      closeBtnMatches.length >= 4 && closeBtnMatches.every((tag) => /type="button"/.test(tag) && /aria-label="/.test(tag))
    );

    ok(
      'index.html & admin.html expose ARIA tablist/tab/tabpanel semantics',
      indexHtml.includes('role="tablist"') &&
      indexHtml.includes('role="tabpanel"') &&
      adminHtml.includes('role="tablist"') &&
      adminHtml.includes('aria-selected="true"') &&
      adminHtml.includes('role="tabpanel"')
    );

    const indexUnpairedLabels = (indexHtml.match(/<label\b(?![^>]*\bfor=)[^>]*>/g) || []);
    const adminUnpairedLabels = (adminHtml.match(/<label\b(?![^>]*\bfor=)[^>]*>/g) || []);
    ok('every static <label> in index.html and admin.html has explicit for attribute', indexUnpairedLabels.length === 0 && adminUnpairedLabels.length === 0);

    ok(
      'no inline style outline:none remains on controls in index.html or admin.html',
      !/style="[^"]*outline:\s*none/i.test(indexHtml) && !/style="[^"]*outline:\s*none/i.test(adminHtml)
    );
    ok(
      'CSS preserves :focus-visible outline rule (uses :not(:focus-visible))',
      styleCss.includes(':focus:not(:focus-visible)') && adminHtml.includes(':focus:not(:focus-visible)')
    );

    ok(
      'app.js implements modal Escape/Tab focus trap, trigger restoration, and accessible step fields',
      appJs.includes('openAccessibleModal') &&
      appJs.includes('closeAccessibleModal') &&
      appJs.includes("e.key === 'Escape'") &&
      appJs.includes("e.key === 'Tab'") &&
      appJs.includes('aria-label="Step ${idx + 1} action"') &&
      appJs.includes('for="step-target-${idx}"') &&
      appJs.includes('aria-label="Move step ${idx + 1} up"') &&
      appJs.includes('aria-label="Remove step ${idx + 1}"')
    );

    ok(
      'app.js removes dead legacy adminModal and switchHeroAuthTab functions',
      !appJs.includes('function openAdminModal') && !appJs.includes('function switchHeroAuthTab')
    );

    ok(
      'visual polish: dark mode btn-remove/subtab contrast, responsive SMTP/folder tree, badge class, multiline placeholder',
      styleCss.includes('[data-theme="dark"] .btn-remove') &&
      styleCss.includes('#folderTree .folder-row') &&
      styleCss.includes('#historySearchInput') &&
      appJs.includes('tree-row-name') &&
      appJs.includes('tree-row-actions') &&
      adminHtml.includes('.smtp-grid { grid-template-columns: 1fr; }') &&
      adminHtml.includes('[data-theme="dark"] .btn-pill-outline.subtab-btn.active') &&
      adminHtml.includes('class="status-badge"') &&
      !adminHtml.includes('class="status-chip"') &&
      !/placeholder='[^']*\\n/.test(adminHtml)
    );

    ok(
      'Tahap 1 revamp: outputEmptyState, single Record Steps, header Feedback trigger, Admin Users filter',
      indexHtml.includes('id="outputEmptyState"') &&
      !indexHtml.includes('id="btnRecordStepsBottom"') &&
      indexHtml.includes('class="btn-pill-outline header-feedback-btn"') &&
      appJs.includes('setOutputEmptyStateVisible') &&
      adminHtml.includes('id="usersFilterForm"') &&
      adminHtml.includes('id="usersFilterStatus"') &&
      adminHtml.includes('id="usersFilterQuery"') &&
      adminHtml.includes('function getFilteredUsers')
    );

    const tokensCss = fs.readFileSync(P('public/css/tokens.css'), 'utf8');
    ok(
      'Tahap 2 revamp: shared tokens.css across 4 pages, mobile stacked-card tables, and tree action touch targets',
      tokensCss.includes('--action-blue') &&
      tokensCss.includes(':focus-visible') &&
      tokensCss.includes('prefers-reduced-motion') &&
      [indexHtml, adminHtml, landingHtml, portfolioHtml].every((h) => h.includes('href="/css/tokens.css"')) &&
      styleCss.includes('.summary-table td[data-label]::before') &&
      adminHtml.includes('.summary-table td[data-label]::before') &&
      adminHtml.includes('data-label="Username"') &&
      adminHtml.includes('data-label="API Key Name"') &&
      appJs.includes('data-label="Matched Selector"') &&
      appJs.includes('data-label="Scenario Name"') &&
      appJs.includes('data-label="API Key Token"') &&
      styleCss.includes('.btn-tree-action') &&
      styleCss.includes('min-height: 44px !important') &&
      appJs.includes('btn-tree-action') &&
      appJs.includes('tree-move-select')
    );

    const howCardCount = (landingHtml.match(/class="how-card"/g) || []).length;
    const pillarCardCount = (landingHtml.match(/class="fcard"/g) || []).length;
    ok(
      'Tahap 3 revamp: landing product preview + 6 pillars, portfolio ID/EN switcher + a11y + zero em dash',
      landingHtml.includes('id="preview"') &&
      landingHtml.includes('id="landingFwChips"') &&
      landingHtml.includes('id="landingCodeSample"') &&
      landingHtml.includes('href="/portfolio.html"') &&
      howCardCount === 3 &&
      pillarCardCount === 6 &&
      !landingHtml.includes('\u2014') &&
      portfolioHtml.includes(':focus-visible') &&
      portfolioHtml.includes('prefers-reduced-motion') &&
      portfolioHtml.includes('setPortfolioLang') &&
      portfolioHtml.includes('id="langBtnId"') &&
      portfolioHtml.includes('id="langBtnEn"') &&
      !portfolioHtml.includes('\u2014')
    );

    ok(
      'dark mode Pure Black canvas palette unified across all 4 pages without changing label tokens',
      tokensCss.includes('--canvas: #000000') &&
      styleCss.includes('--canvas: #000000') &&
      adminHtml.includes('--canvas: #000000') &&
      landingHtml.includes('--bg:#000000') &&
      portfolioHtml.includes('--surface:#000000')
    );

    ok(
      'full ID/EN post-login i18n coverage across /app and /admin',
      indexHtml.includes('data-i18n="builder_title"') &&
      indexHtml.includes('data-i18n="output_spec_title"') &&
      indexHtml.includes('data-i18n="hist_card_title"') &&
      indexHtml.includes('data-i18n="ak_title"') &&
      indexHtml.includes('data-i18n="modal_fb_title"') &&
      appJs.includes('function t(key, vars)') &&
      appJs.includes('renderSteps(true)') &&
      appJs.includes('refreshProjectAndSuitePlaceholders') &&
      adminHtml.includes('id="adminLangId"') &&
      adminHtml.includes('id="adminLangEn"') &&
      adminHtml.includes('window.setAdminLang') &&
      adminHtml.includes('ADMIN_I18N')
    );
  }

  console.log('\nLow & UX tests passed: ' + passed);
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
