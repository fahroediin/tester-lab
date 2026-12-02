# Suite User Story, Acceptance Criteria & Test Case ID Traceability Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menambahkan dukungan opsional User Story dan Acceptance Criteria di dalam Suite (dengan aturan `1 AC = maksimal 1 Scenario aktif`) serta `Test Case ID` opsional per Scenario untuk kebutuhan traceability dokumen BA, sekaligus menampilkan struktur `Project -> Suite -> User Stories -> Acceptance Criteria -> Scenario` beserta evidence pada tree riwayat, progress/ringkasan Run Suite, dan laporan HTML/PDF.

**Architecture:** Menggunakan pendekatan aditif di atas struktur existing (`folders -> suites -> flow_history` + `suite_runs`) tanpa membekukan `flow_history` atau menulis ulang frontend ke React. Dua tabel baru (`user_stories` dan `acceptance_criteria`) ditambahkan di bawah `suites`, sedangkan `flow_history` mendapat dua kolom opsional (`ac_id` dan `test_case_id`) yang bernilai `NULL` secara default agar seluruh skenario lama, CLI/API caller, dan fitur Suite Run tetap berjalan tanpa breaking change. Logika aturan `1 AC = 1 Scenario`, pengurutan eksekusi berbasis hierarki, dan builder laporan dipisahkan menjadi helper TypeScript pure supaya dapat diuji tuntas melalui `npm test` tanpa koneksi Supabase/Playwright.

**Tech Stack:** TypeScript, Express, Supabase (PostgreSQL), Playwright runner & suite report exporter, Vanilla JS frontend dengan `APP_I18N` bilingual ID/EN, dan unit/integration test script Node `assert` di `scripts/`.

**Spec:** Desain singkat yang telah disetujui pengguna pada sesi `2026-12-02` (opsional per Suite, `1 Suite -> N User Story -> M Acceptance Criteria -> 1 Scenario`, `Test Case ID` opsional, fallback mulus untuk Suite/Scenario lama).

---

## Global Constraints

1. **Opsional & Zero Breaking Change:** Suite tanpa User Story tetap berperilaku dan tampil persis seperti sekarang (`Project -> Suite -> Scenario`). Scenario tanpa AC (`ac_id = null`) dan tanpa `test_case_id` tetap valid, dapat dibuat, diedit, dijalankan, serta tetap tampil di bawah grup `"Tanpa AC"` jika Suite memiliki User Story.
2. **Identitas Scenario Tetap `(testSuite + folderId + suiteId)`:** `matchesScenarioIdentity()` pada `src/server/flow-history-store.ts` tidak diubah agar perilaku edit-in-place saat re-generate tetap utuh; `ac_id` dan `test_case_id` adalah metadata traceability opsional pada record tersebut.
3. **1 AC = Maksimal 1 Scenario Aktif (Non-Unique di Raw `flow_history`):** Replay dari Flow History (`POST /api/v1/run-test` dengan `saveAsNewHistory: true`) menyisipkan baris `flow_history` baru untuk nama skenario yang sama. Karena itu kolom `flow_history.ac_id` tidak memakai constraint `UNIQUE` di level database (cukup index biasa), melainkan aturan 1 AC = 1 Scenario aktif ditegakkan di layer aplikasi terhadap hasil deduped `dedupeLatestByName` per suite (mengembalikan HTTP `409` bila AC sudah dipakai skenario lain).
4. **Urutan Eksekusi & Tampilan Run Suite:** Jika Suite memiliki minimal satu User Story, urutan eksekusi dan tampilan Run Suite mengikuti `user_stories.sort_order -> acceptance_criteria.sort_order -> scenario`, diikuti skenario `"Tanpa AC"` berdasarkan `suites.scenario_order`. Jika Suite tidak punya User Story, urutan tetap 100% menggunakan `suites.scenario_order`.
5. **Status AC Kosong saat Run Suite:** Acceptance Criteria yang belum memiliki Scenario tampil pada progress, ringkasan hasil, dan report HTML/PDF sebagai status netral (`Belum ada scenario` / skipped tanpa menggagalkan `PASSED` pada scenario lain yang lulus, konsisten dengan `computeJobStatus()`).
6. **Keamanan & Konsistensi UI ID/EN:** Semua teks input user (`code`, `title`, `narrative`, `description`, `testCaseId`, `projectName`) wajib melewati `escapeHtml()` di frontend dan `esc()` di HTML report generator. Semua elemen UI baru wajib memakai `data-i18n` / `t(...)` lengkap di `APP_I18N.en` dan `APP_I18N.id`, serta mematuhi validasi kepemilikan `suite -> folders`.
7. **Test Suite Wajib Hijau:** Test pure/integrasi baru didaftarkan ke script `test` di `package.json`, dan seluruh `npm run build && npm test` harus lolos tanpa regresi.

---

## Review Focus

1. **Replay `run-test` (`saveAsNewHistory: true`) kehilangan atau memicu bentrok `ac_id`:** Ketika skenario yang sudah tertaut ke AC dimuat ke Builder lalu dijalankan dengan `saveAsNewHistory: true`, record baru di `flow_history` wajib mewarisi `ac_id` dan `test_case_id` dari payload atau dari `existingHistory` (bukan hilang menjadi `null`, dan tidak ditolak oleh validasi 1 AC = 1 Scenario).
2. **Validasi kepemilikan & penautan lintas Suite (`400` vs `409`):** `POST /api/v1/generate-script` dan `PATCH /api/v1/history/:id/traceability` wajib menolak (`400`) jika `acId` tidak ditemukan atau bukan milik `suiteId` scenario tersebut, serta menolak (`409`) jika `acId` sedang dipakai scenario lain dengan nama berbeda pada suite yang sama.
3. **Pemindahan Project atau Suite meninggalkan referensi AC yatim (`ac_id`):** Saat skenario dipindahkan lewat `PATCH /api/v1/history/:id/project` (keluar suite) atau `PATCH /api/v1/history/:id/suite` ke suite lain, `ac_id` wajib otomatis direset menjadi `null` (sedangkan `test_case_id` dipertahankan).
4. **Omit field `acId`/`testCaseId` pada API caller lama (`undefined` vs `null`):** `updateHistory()` dan `generate-script` tidak boleh menghapus `ac_id` atau `test_case_id` yang sudah ada ketika caller lama (seperti CLI/API key integration) tidak mengirim kedua field tersebut; penghapusan hanya terjadi jika eksplisit dikirim `null` atau string kosong.
5. **Backward compatibility `suite_runs` lama & XSS escaping pada report:** Record `suite_runs` yang disimpan sebelum fitur ini tidak memiliki `project_name` atau `story_groups`; `buildSuiteReport()` dan `renderSuiteReportHtml()` wajib fallback ke tampilan flat secara aman dan tetap melakukan escaping HTML untuk seluruh field baru.

---

## Peta File & Batas Modul

| File | Aksi | Tanggung Jawab |
| :--- | :--- | :--- |
| `supabase/schema.sql` | Ubah | Menambahkan definisi tabel `user_stories`, `acceptance_criteria`, RLS, index, serta kolom `ac_id` & `test_case_id` di `flow_history`. |
| `supabase/migration-add-story-ac-traceability.sql` | Buat | Migrasi idempoten untuk DB existing (`user_stories`, `acceptance_criteria`, kolom `flow_history.ac_id` & `test_case_id`, kolom `suite_runs.project_name` & `story_groups`, plus RLS). |
| `supabase/migration-add-suite-runs.sql` | Ubah | Menjaga definisi dasar `suite_runs` tetap sinkron dengan kolom opsional `project_name` dan `story_groups`. |
| `src/server/story-store.ts` | Buat | Model & CRUD Supabase untuk `UserStory` & `AcceptanceCriterion`, lookup `getCriterionWithSuite`, serta helper pure `findActiveAcConflict`, `normalizeOptionalTag`, dan `buildSuiteExecutionPlan`. |
| `src/server/flow-history-store.ts` | Ubah | Menambah `acId` & `testCaseId` pada `FlowHistory`, `FlowHistorySummary`, `addHistory`, `getUserHistorySummaries`, `getRunnableScenariosBySuite`, dan `updateHistory`. |
| `src/server/suite-run-store.ts` | Ubah | Menyimpan dan membaca kolom opsional `projectName` dan `storyGroups` pada `SuiteRun`. |
| `src/server/routes/story-routes.ts` | Buat | Endpoint CRUD `user_stories` & `acceptance_criteria` (`/suites/:suiteId/stories`, `/stories/:id`, `/stories/:storyId/criteria`, `/acceptance-criteria/:id`) dengan guard kepemilikan. |
| `src/server/index.ts` | Ubah | Mendaftarkan `storyRoutes` di bawah `/api/v1` sebelum `testRoutes`. |
| `src/server/routes/test-routes.ts` | Ubah | Menerima & memvalidasi `acId` + `testCaseId` opsional pada `POST /generate-script`, serta mewariskan `acId` + `testCaseId` pada `POST /run-test` saat `saveAsNewHistory: true`. |
| `src/server/routes/history-routes.ts` | Ubah | Mengekspos `acId` & `testCaseId` di list/detail, mereset `acId: null` saat pindah project/suite berbeda, dan menambah `PATCH /api/v1/history/:id/traceability`. |
| `src/server/services/run-suite-service.ts` | Ubah | Memperkaya scenario dengan metadata Story/AC/`testCaseId`, mengurutkan via `buildSuiteExecutionPlan`, serta mengirim `projectName` & `storyGroups` di event `start` dan hasil `RunSuiteResult`. |
| `src/server/routes/suite-routes.ts` | Ubah | Mengirim `projectName` & `storyGroups` saat menyimpan `suite_runs` dan saat memanggil `buildSuiteReport`. |
| `src/server/services/suite-report-service.ts` | Ubah | Merender struktur `Project -> Suite -> User Story -> Acceptance Criteria -> Scenario (+ Test Case ID)` dan status `Belum ada scenario`, dengan fallback flat untuk data lama. |
| `public/index.html` | Ubah | Menambah field opsional `Test Case ID` & dropdown `Acceptance Criteria` di Builder, placeholder kolom/info di History Detail Modal, serta modal kelola User Story, Acceptance Criteria, dan tautan Traceability. |
| `public/css/style.css` | Ubah | Menambah styling badge `TC ID`, `AC`, indikator node Story/AC di tree, dan container group hierarchy di modal Run Suite. |
| `public/js/app.js` | Ubah | Tree 4-level di `renderFolderTree()`, tombol `+ User Story` di baris Suite, modal CRUD US/AC, `+ Scenario` prefill ke Builder, edit traceability scenario lama, tree-grouped `openSuiteProgress` & `showRunSuiteResult`, search filter, serta terjemahan lengkap `APP_I18N` ID/EN. |
| `scripts/test-traceability.js` & `package.json` | Buat / Ubah | Test suite pure untuk aturan 1:1 AC conflict, ordering plan, report builder/HTML escaping, serta verifikasi export route/store; didaftarkan di script `test`. |

---

## Tahapan Task Implementasi

### Task 1: Migrasi Skema Database (`user_stories`, `acceptance_criteria`, `flow_history`, `suite_runs`)

**Files:**
- Create: `supabase/migration-add-story-ac-traceability.sql`
- Modify: `supabase/schema.sql`
- Modify: `supabase/migration-add-suite-runs.sql`

**Interfaces:**
- Produces tabel `user_stories`: `id UUID`, `suite_id UUID NOT NULL REFERENCES suites(id) ON DELETE CASCADE`, `code TEXT NOT NULL DEFAULT ''`, `title TEXT NOT NULL`, `narrative TEXT NOT NULL DEFAULT ''`, `sort_order INTEGER NOT NULL DEFAULT 0`, `created_at TIMESTAMPTZ`.
- Produces tabel `acceptance_criteria`: `id UUID PRIMARY KEY`, `user_story_id UUID NOT NULL REFERENCES user_stories(id) ON DELETE CASCADE`, `code TEXT NOT NULL DEFAULT ''`, `description TEXT NOT NULL`, `sort_order INTEGER NOT NULL DEFAULT 0`, `created_at TIMESTAMPTZ`.
- Produces kolom `flow_history`: `ac_id UUID REFERENCES acceptance_criteria(id) ON DELETE SET NULL`, `test_case_id TEXT`.
- Produces kolom `suite_runs`: `project_name TEXT`, `story_groups JSONB`.

- [ ] **Step 1: Buat file migrasi idempoten `supabase/migration-add-story-ac-traceability.sql`**
  Tulis blok SQL idempoten (`CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, `ENABLE ROW LEVEL SECURITY`, `DROP POLICY IF EXISTS` + `CREATE POLICY ... FOR ALL TO service_role USING (true) WITH CHECK (true)`), mencakup:
  - Tabel `user_stories` dan index `idx_user_stories_suite_id (suite_id, sort_order, created_at)`.
  - Tabel `acceptance_criteria` dan index `idx_acceptance_criteria_story_id (user_story_id, sort_order, created_at)`.
  - `ALTER TABLE flow_history ADD COLUMN IF NOT EXISTS ac_id UUID REFERENCES acceptance_criteria(id) ON DELETE SET NULL;`
  - `ALTER TABLE flow_history ADD COLUMN IF NOT EXISTS test_case_id TEXT;`
  - Index `idx_flow_history_ac_id ON flow_history (ac_id)`.
  - `ALTER TABLE suite_runs ADD COLUMN IF NOT EXISTS project_name TEXT;`
  - `ALTER TABLE suite_runs ADD COLUMN IF NOT EXISTS story_groups JSONB;`
  - Catatan komentar bahwa `flow_history.ac_id` sengaja tidak diberi constraint `UNIQUE` di DB agar replay `saveAsNewHistory` tetap aman; aturan `1 AC = 1 Scenario aktif` dijaga di layer aplikasi.

- [ ] **Step 2: Sinkronkan `supabase/schema.sql` dan `supabase/migration-add-suite-runs.sql`**
  Tambahkan definisi tabel `user_stories`, `acceptance_criteria`, index, RLS policy, serta dua kolom baru pada `flow_history` di `supabase/schema.sql`. Tambahkan `project_name` dan `story_groups` (`ADD COLUMN IF NOT EXISTS`) ke `supabase/migration-add-suite-runs.sql` agar instalasi fresh tetap konsisten.

- [ ] **Step 3: Verifikasi struktur SQL & commit Task 1**
  Periksa tidak ada typo nama tabel (`folders`, `suites`, `flow_history`, `suite_runs`) dan tidak ada constraint `UNIQUE` pada `flow_history.ac_id`.
  Jalankan:
  ```bash
  git add supabase/migration-add-story-ac-traceability.sql supabase/schema.sql supabase/migration-add-suite-runs.sql
  git commit -m "feat(db): add optional user stories, acceptance criteria, and test case id schema"
  ```

---

### Task 2: Store Backend (`story-store.ts`, Perluasan `flow-history-store.ts` & `suite-run-store.ts`) + Helper Pure

**Files:**
- Create: `src/server/story-store.ts`
- Modify: `src/server/flow-history-store.ts`
- Modify: `src/server/suite-run-store.ts`
- Create: `scripts/test-traceability.js`

**Interfaces:**
- Produces di `src/server/story-store.ts`:
  - `export interface UserStory { id: string; suiteId: string; code: string; title: string; narrative: string; sortOrder: number; createdAt: string; }`
  - `export interface AcceptanceCriterion { id: string; userStoryId: string; code: string; description: string; sortOrder: number; createdAt: string; }`
  - `export interface SuiteStoryNode extends UserStory { criteria: AcceptanceCriterion[]; }`
  - `export interface StoryRunCriterionSnapshot { acId: string; acCode: string; acDescription: string; scenarioName: string | null; }`
  - `export interface StoryRunGroup { storyId: string; storyCode: string; storyTitle: string; criteria: StoryRunCriterionSnapshot[]; }`
  - `export function normalizeOptionalTag(raw: unknown, maxLen?: number): string | null` (mengembalikan `null` bila kosong/whitespace, atau string ter-trim dengan batas panjang `maxLen`, default `64`).
  - `export function findActiveAcConflict(activeScenarios: Array<{ testSuite: string; acId?: string | null }>, targetAcId: string | null | undefined, currentScenarioName?: string): { testSuite: string } | null`
    (memeriksa apakah `targetAcId` sudah dipakai oleh skenario lain di array `activeScenarios` dengan nama normalisasi berbeda dari `currentScenarioName`; mengembalikan `{ testSuite }` atau `null`).
  - `export function buildSuiteExecutionPlan<T extends { id: string; testSuite: string; acId?: string | null }>(scenarios: T[], stories: SuiteStoryNode[], legacyOrderMap: Record<string, number>): { orderedScenarios: T[]; storyGroups: StoryRunGroup[]; scenarioMetaById: Map<string, { storyId: string; storyCode: string; storyTitle: string; acId: string; acCode: string; acDescription: string }> }`
  - CRUD Supabase:
    - `getStoriesBySuiteId(suiteId: string): Promise<UserStory[]>`
    - `getStoryTreeBySuiteId(suiteId: string): Promise<SuiteStoryNode[]>`
    - `getStoryById(storyId: string): Promise<UserStory | undefined>`
    - `createStory(suiteId: string, input: { code?: string; title: string; narrative?: string; sortOrder?: number }): Promise<UserStory>`
    - `updateStory(storyId: string, updates: { code?: string; title?: string; narrative?: string; sortOrder?: number }): Promise<UserStory | null>`
    - `deleteStory(storyId: string): Promise<boolean>`
    - `getCriterionById(criterionId: string): Promise<AcceptanceCriterion | undefined>`
    - `createCriterion(storyId: string, input: { code?: string; description: string; sortOrder?: number }): Promise<AcceptanceCriterion>`
    - `updateCriterion(criterionId: string, updates: { code?: string; description?: string; sortOrder?: number }): Promise<AcceptanceCriterion | null>`
    - `deleteCriterion(criterionId: string): Promise<boolean>`
    - `getCriterionWithSuite(criterionId: string): Promise<{ criterion: AcceptanceCriterion; story: UserStory; suiteId: string } | undefined>`
- Produces di `src/server/flow-history-store.ts`:
  - `FlowHistory` dan `FlowHistorySummary` mendapat `acId?: string | null` dan `testCaseId?: string | null`.
  - `getRunnableScenariosBySuite(...)` menambah `acId?: string | null` dan `testCaseId?: string | null` pada setiap item return.
  - `addHistory(...)` menyertakan `ac_id: record.acId ?? null` dan `test_case_id: record.testCaseId ?? null`.
  - `updateHistory(...)` mengecek `if ('acId' in updates) updatePayload.ac_id = updates.acId ?? null;` dan `if ('testCaseId' in updates) updatePayload.test_case_id = updates.testCaseId ?? null;` sehingga field yang `undefined` tidak menghapus nilai lama.
- Produces di `src/server/suite-run-store.ts`:
  - `SuiteRun` mendapat `projectName?: string` dan `storyGroups?: StoryRunGroup[]`.

- [ ] **Step 1: Tulis unit test gagal pertama di `scripts/test-traceability.js` (bagian pure story/AC/conflict)**
  Tulis test assertions untuk:
  - `normalizeOptionalTag('  TC-001  ') === 'TC-001'`, `normalizeOptionalTag('   ') === null`, `normalizeOptionalTag(null) === null`.
  - `findActiveAcConflict([{ testSuite: 'Login Valid', acId: 'ac-1' }], 'ac-1', 'Register')` mengembalikan `{ testSuite: 'Login Valid' }`.
  - `findActiveAcConflict([{ testSuite: 'Login Valid', acId: 'ac-1' }], 'ac-1', '  login valid ')` mengembalikan `null` (re-generate scenario yang sama diizinkan).
  - `buildSuiteExecutionPlan` ketika `stories = []`: urutan scenario identik dengan `legacyOrderMap` dan `storyGroups = []`.
  - `buildSuiteExecutionPlan` ketika `stories` ada: mengurutkan scenario terhubung AC sesuai urutan Story -> AC, menempatkan scenario `"Tanpa AC"` di belakang sesuai `legacyOrderMap`, serta tetap mencantumkan AC yang belum punya scenario pada `storyGroups[i].criteria` dengan `scenarioName: null`.

- [ ] **Step 2: Jalankan test untuk verifikasi kegagalan awal (RED)**
  Run: `npm run build && node scripts/test-traceability.js`
  Expected: FAIL karena `../dist/server/story-store.js` belum ada.

- [ ] **Step 3: Implementasikan `src/server/story-store.ts`, perluas `src/server/flow-history-store.ts`, dan perbarui `src/server/suite-run-store.ts`**
  Ikuti pola query & error handling pada `src/server/suite-store.ts`. Pada `createStory` / `createCriterion`, jika `sortOrder` tidak dikirim, hitung otomatis dari urutan max saat ini (`nextSortOrder = max + 1` atau jumlah item existing). Pada `flow-history-store.ts`, perbarui interface `FlowHistoryRow`, `rowToFlowHistory`, `getUserHistorySummaries`, `getRunnableScenariosBySuite`, `addHistory`, dan `updateHistory`.

- [ ] **Step 4: Jalankan build dan test untuk verifikasi lulus (GREEN)**
  Run: `npm run build && node scripts/test-traceability.js`
  Expected: PASS seluruh assertions Task 2.

- [ ] **Step 5: Commit Task 2**
  ```bash
  git add src/server/story-store.ts src/server/flow-history-store.ts src/server/suite-run-store.ts scripts/test-traceability.js
  git commit -m "feat(store): add story/ac store and optional traceability fields on history and suite runs"
  ```

---

### Task 3: Backend API Routes (`story-routes.ts`, `test-routes.ts`, `history-routes.ts`, `index.ts`)

**Files:**
- Create: `src/server/routes/story-routes.ts`
- Modify: `src/server/index.ts`
- Modify: `src/server/routes/test-routes.ts`
- Modify: `src/server/routes/history-routes.ts`
- Test: `scripts/test-traceability.js`

**Interfaces:**
- Consumes: `story-store.ts`, `suite-store.ts` (`getSuiteById`), `folder-store.ts` (`getProjectById`), `flow-history-store.ts` (`getRunnableScenariosBySuite`, `getHistoryById`, `updateHistory`), `services/run-suite-service.ts` (`dedupeLatestByName`), `auth-middleware.ts`.
- Produces di `src/server/routes/story-routes.ts`:
  - `export const storyRoutes: Router` dengan helper pure `validateStoryInput(...)` & `validateCriterionInput(...)`, dan route:
    - `GET /suites/:suiteId/stories` -> `{ success: true, stories: SuiteStoryNode[] }`
    - `POST /suites/:suiteId/stories` -> `{ success: true, story: UserStory }`
    - `PATCH /stories/:id` -> `{ success: true, story: UserStory }`
    - `DELETE /stories/:id` -> `{ success: true }`
    - `POST /stories/:storyId/criteria` -> `{ success: true, criterion: AcceptanceCriterion }`
    - `PATCH /acceptance-criteria/:id` -> `{ success: true, criterion: AcceptanceCriterion }`
    - `DELETE /acceptance-criteria/:id` -> `{ success: true }`
  - Note registrasi di `src/server/index.ts`: daftarkan `app.use('/api/v1', storyRoutes)` tepat sebelum `app.use('/api/v1/suites', suiteRoutes)` agar `/api/v1/suites/:suiteId/stories` langsung ditangani `storyRoutes`, sedangkan `/api/v1/suites/:suiteId/run` dan endpoint suite lainnya tetap jatuh ke `suiteRoutes`.
- Produces di `src/server/routes/test-routes.ts`:
  - Helper pure `resolveTraceabilityForReplay(input: { reqAcId?: unknown; reqTestCaseId?: unknown; existingAcId?: string | null; existingTestCaseId?: string | null; keepSuiteId?: string; acSuiteId?: string | null }): { acId: string | null; testCaseId: string | null }`.
- Produces di `src/server/routes/history-routes.ts`:
  - `PATCH /api/v1/history/:id/traceability` menerima `{ acId?: string | null, testCaseId?: string | null }`.

- [ ] **Step 1: Tambah test di `scripts/test-traceability.js` untuk helper validasi input & aturan pindah project/suite**
  Tambahkan test assertions pada `scripts/test-traceability.js` untuk:
  - Export router `storyRoutes` dan fungsi pure helper validasi (`validateStoryInput`, `validateCriterionInput` dari `story-routes.ts` dan `resolveTraceabilityForReplay` dari `test-routes.ts`).
  - Validasi `title` kosong ditolak, `title` > 200 char ditolak, `code` > 40 char ditolak.
  - Skenario pindah ke project level (`PATCH /:id/project`) -> `acId` menjadi `null`; pindah ke suite berbeda (`PATCH /:id/suite`) -> `acId` menjadi `null`; pindah ke suite yang sama -> `acId` dipertahankan.
  - Skenario replay `run-test` (`saveAsNewHistory: true`): bila `req.body.acId === undefined` dan `existingHistory` punya `acId`, maka nilai `acId` & `testCaseId` dari `existingHistory` ikut terbawa ke record baru.

- [ ] **Step 2: Jalankan test untuk melihat kegagalan (RED)**
  Run: `npm run build && node scripts/test-traceability.js`
  Expected: FAIL karena `story-routes.js` & helper traceability belum diimplementasikan.

- [ ] **Step 3: Implementasikan `src/server/routes/story-routes.ts` dan daftarkan di `src/server/index.ts`**
  Terapkan helper kepemilikan `requireOwnedSuite(req, res, suiteId)` (cek `getSuiteById` -> `getProjectById` -> `project.userId === req.user!.id || req.user!.role === 'admin'`). Pastikan semua operasi tulis Story/AC mencatat `addLog(...)`.

- [ ] **Step 4: Perbarui `src/server/routes/test-routes.ts` dan `src/server/routes/history-routes.ts`**
  - Di `POST /api/v1/generate-script`:
    - Parse opsional `rawAcId = req.body.acId` dan `rawTestCaseId = req.body.testCaseId`.
    - Jika `rawAcId` berupa string non-kosong: cek `getCriterionWithSuite(rawAcId)` -> harus ada dan `suiteId === suite.id` (bila tidak, HTTP `400`). Kemudian cek `findActiveAcConflict(dedupeLatestByName(await getRunnableScenariosBySuite(req.user!.id, suite.id)), rawAcId, scenarioName)` -> bila bentrok, HTTP `409` dengan pesan jelas menyebut nama scenario yang sudah terhubung ke AC tersebut.
    - Saat `existing` ditemukan: hanya sertakan `acId` pada `updateHistory(...)` jika `req.body.acId !== undefined`; hanya sertakan `testCaseId` jika `req.body.testCaseId !== undefined`.
    - Kembalikan `acId: historyRecord.acId ?? null` dan `testCaseId: historyRecord.testCaseId ?? null` di respons JSON `/generate-script`.
  - Di `POST /api/v1/run-test` (`saveAsNewHistory`):
    - Lookup `existingHistory` (jika `req.body.historyId` valid milik user) sebelum `addHistory(...)`, lalu teruskan `acId` (bila `keepSuiteId` sama dengan suite milik AC tersebut) dan `testCaseId` agar replay tidak kehilangan metadata traceability.
  - Di `src/server/routes/history-routes.ts`:
    - Sertakan `acId: h.acId || null` & `testCaseId: h.testCaseId || null` di summary `GET /`.
    - Reset `acId: null` di `PATCH /:id/project`.
    - Di `PATCH /:id/suite`: bila `(suiteId ?? null) !== (record.suiteId ?? null)`, kirim `acId: null` ke `updateHistory`.
    - Tambah `PATCH /:id/traceability`: cek ownership `record`, validasi `acId` (harus milik `record.suiteId` jika non-null; menolak jika scenario belum punya `suiteId`), cek `findActiveAcConflict`, validasi panjang `testCaseId` (max 64 via `normalizeOptionalTag`), simpan via `updateHistory`, catat `addLog`, dan kembalikan `{ success: true, data: { id, acId, testCaseId } }`.

- [ ] **Step 5: Jalankan build & seluruh test (termasuk `test-suites.js`)**
  Run: `npm run build && node scripts/test-traceability.js && node scripts/test-suites.js`
  Expected: PASS tanpa error.

- [ ] **Step 6: Commit Task 3**
  ```bash
  git add src/server/routes/story-routes.ts src/server/index.ts src/server/routes/test-routes.ts src/server/routes/history-routes.ts scripts/test-traceability.js
  git commit -m "feat(api): add story/ac endpoints and optional traceability on generate, run, and history routes"
  ```

---

### Task 4: Run Suite Hierarkis & Upgrade Report HTML/PDF Traceability

**Files:**
- Modify: `src/server/services/run-suite-service.ts`
- Modify: `src/server/routes/suite-routes.ts`
- Modify: `src/server/services/suite-report-service.ts`
- Test: `scripts/test-traceability.js`

**Interfaces:**
- Consumes: `story-store.ts` (`getStoryTreeBySuiteId`, `buildSuiteExecutionPlan`, `StoryRunGroup`), `folder-store.ts` (`getProjectById`).
- Produces di `src/server/services/run-suite-service.ts`:
  - `ScenarioResult`: tambah field opsional `testCaseId?: string | null`, `acId?: string | null`, `acCode?: string`, `acDescription?: string`, `storyId?: string`, `storyCode?: string`, `storyTitle?: string`.
  - `RunSuiteResult`: tambah `projectName?: string`, `suiteName?: string`, `storyGroups?: StoryRunGroup[]`.
  - `ProgressEvent` (`start`): tambah `projectName?: string`, `suiteName?: string`, `storyGroups?: StoryRunGroup[]` dan metadata opsional per item `scenarios`.
- Produces di `src/server/services/suite-report-service.ts`:
  - `SuiteReport`: tambah `projectName?: string`, `storyGroups?: StoryRunGroup[]`.
  - `SuiteReportScenario`: tambah `testCaseId?: string | null`, `storyId?: string`, `storyCode?: string`, `storyTitle?: string`, `acId?: string | null`, `acCode?: string`, `acDescription?: string`.
  - `renderSuiteReportHtml(report, images)`: bila `storyGroups` berisi minimal 1 User Story, tampilkan section berjenjang `Project > Suite -> User Story -> Acceptance Criteria -> Scenario (+ TC ID badge)`, tampilkan `Belum ada scenario` untuk AC yang `scenarioName` atau hasil run-nya tidak ditemukan, dan tampilkan grup `Tanpa AC` di bagian akhir jika ada scenario unlinked. Bila `storyGroups` kosong/absent, render tampilan flat lama agar 100% kompatibel dengan `suite_runs` historis.

- [ ] **Step 1: Tambah test di `scripts/test-traceability.js` untuk `makeStartEvent`, `buildSuiteReport`, dan `renderSuiteReportHtml`**
  Tulis assertions yang memverifikasi:
  - `buildSuiteReport` mewariskan `projectName`, `storyGroups`, dan `testCaseId`/`acCode`/`storyTitle` per scenario.
  - `renderSuiteReportHtml` untuk suite dengan User Story merender heading Project -> Suite, nama User Story, kode & deskripsi AC, badge `testCaseId`, label `Belum ada scenario` pada AC kosong, dan grup `Tanpa AC` untuk scenario tanpa AC.
  - `renderSuiteReportHtml` melakukan escaping pada `<script>` di dalam `storyTitle`, `acDescription`, `testCaseId`, dan `projectName`.
  - `renderSuiteReportHtml` untuk report tanpa `storyGroups` (legacy) tetap lulus tanpa label `Tanpa AC` atau error.

- [ ] **Step 2: Jalankan test untuk verifikasi gagal (RED)**
  Run: `npm run build && node scripts/test-traceability.js`
  Expected: FAIL pada assertions report hierarkis baru.

- [ ] **Step 3: Perbarui `src/server/services/run-suite-service.ts`, `src/server/routes/suite-routes.ts`, dan `src/server/services/suite-report-service.ts`**
  - Di `run-suite-service.ts`:
    - Pada `runSuiteForSuite(userId, suiteId, onProgress, options?)`: ambil `suite` (atau `suiteName`/`projectName` via `getSuiteById` & `getProjectById`), ambil `stories = await getStoryTreeBySuiteId(suiteId)`, lalu susun urutan dengan `buildSuiteExecutionPlan(dedupeLatestByName(raw), stories, orderMap)`.
    - Teruskan metadata `testCaseId`, `acId`, `acCode`, `acDescription`, `storyId`, `storyCode`, `storyTitle` dari `SuiteScenario` ke setiap `ScenarioResult` yang dihasilkan `runScenariosWithProgress(...)`.
    - Sertakan `projectName`, `suiteName`, dan `storyGroups` pada event `start` (`makeStartEvent`) dan return value `RunSuiteResult`.
  - Di `suite-routes.ts`:
    - Pada `POST /:suiteId/run`: teruskan `projectName: result.projectName`, `storyGroups: result.storyGroups` saat memanggil `addSuiteRun(...)`.
    - Pada `GET /:suiteId/report:format`: baca `projectName: run.projectName || project.name`, `storyGroups: run.storyGroups` ke `buildSuiteReport(...)`. (Perhatikan bahwa `exportSuiteReport` di `src/server/services/suite-report-export.ts` langsung memanggil `renderSuiteReportHtml(report, images)`, sehingga format HTML dan PDF otomatis mendapat struktur hierarkis yang sama.)

- [ ] **Step 4: Jalankan build & seluruh test backend**
  Run: `npm run build && node scripts/test-traceability.js && node scripts/test-suites.js`
  Expected: PASS seluruh unit & integration checks.

- [ ] **Step 5: Commit Task 4**
  ```bash
  git add src/server/services/run-suite-service.ts src/server/routes/suite-routes.ts src/server/services/suite-report-service.ts scripts/test-traceability.js
  git commit -m "feat(report): add Project > User Story > AC > Scenario hierarchy to suite runs and exports"
  ```

---

### Task 5: Frontend Tree Hierarchy (`+ User Story`), Modal Kelola US/AC, Builder & History Table

**Files:**
- Modify: `public/index.html`
- Modify: `public/css/style.css`
- Modify: `public/js/app.js`

**Interfaces:**
- Consumes API:
  - `GET/POST /api/v1/suites/:suiteId/stories`
  - `PATCH/DELETE /api/v1/stories/:id`
  - `POST /api/v1/stories/:storyId/criteria`
  - `PATCH/DELETE /api/v1/acceptance-criteria/:id`
  - `POST /api/v1/generate-script` (dengan `acId` & `testCaseId` opsional)
  - `PATCH /api/v1/history/:id/traceability`
- State di `public/js/app.js`:
  - `suiteStoriesCache` (`Map<string, Array>`), `expandedStories` (`Record<string, boolean>`), `expandedCriteria` (`Record<string, boolean>`).

- [ ] **Step 1: Perbarui `public/index.html` (Builder, Detail Modal, & Modal CRUD US/AC/Traceability)**
  - Di Form Builder (sekitar `#testSuite` dan `#suiteSelectGroup` di `public/index.html`):
    - Tambah input opsional `id="testCaseId"` (placeholder `e.g. TC-001`, maxlength 64, label dengan `data-i18n="lbl_tc_id_opt"`).
    - Tambah dropdown opsional `id="acSelect"` (disamping atau tepat di bawah `Suite`, default option `"Tanpa Acceptance Criteria (Opsional)"`, terisi ketika `suiteSelect` dipilih dan Suite memiliki User Story/AC; tetap bisa dikosongkan).
  - Di `historyDetailModal`: tambah tampilan read-only + tombol cepat edit traceability (`TC ID` & `AC`) untuk scenario tersebut (`#histTraceabilityRow` / `#histTcId`).
  - Tambah accessible modal ringkas di `public/index.html`:
    - `storyFormModal` (untuk Tambah / Edit User Story: `code` opsional e.g. `US-01`, `title` wajib, `narrative` opsional).
    - `criterionFormModal` (untuk Tambah / Edit Acceptance Criteria: `code` opsional e.g. `AC-01.01`, `description` wajib).
    - `editTraceabilityModal` (untuk mengedit `Test Case ID` dan/atau memilih/melepas link `Acceptance Criteria` pada scenario yang sudah ada di History tanpa regenerate).
  - Daftarkan semua modal baru di `MODAL_CLOSE_HANDLERS` (`public/js/app.js`) agar tombol `Escape` & focus return berjalan sesuai pola aksesibilitas existing.

- [ ] **Step 2: Tambah styling ringan di `public/css/style.css`**
  Tambah class untuk badge `tc-id-badge`, `ac-code-badge`, styling baris tree `story-tree-row` dan `ac-tree-row` (menggunakan token `--hairline`, `--surface-2`, `--ink`, `--slate`, `--accent-soft` agar selaras pada light mode dan pure black dark mode).

- [ ] **Step 3: Perbarui `public/js/app.js` untuk Builder & Tree Hierarchy (`+ User Story`)**
  - Tambah helper `loadSuiteStories(suiteId, forceReload)` yang memanggil `GET /api/v1/suites/:suiteId/stories` dan menyimpan ke `suiteStoriesCache`. Panggil di `loadAllProjectSuites()` secara paralel (best-effort) dan setelah mutasi US/AC.
  - Perbarui `loadSuites` & tambah `onSuiteChange()` untuk mengisi `#acSelect` dari `suiteStoriesCache`, menandai AC yang sudah punya scenario aktif di suite tersebut sebagai `(sudah dipakai: <Nama Scenario>)` (kecuali scenario yang sedang di-load untuk edit!), sehingga aturan `1 AC = 1 Scenario` jelas di UI.
  - Tambah `startScenarioFromCriterion(projectId, suiteId, acId)`: beralih ke tab Builder (`switchTab('builder')`), memilih Project, Suite, dan AC secara otomatis, dan fokus ke `#testSuite` (Scenario Name) atau `#testCaseId`.
  - Perbarui `generateScript()` untuk menyertakan `testCaseId` dan `acId` (atau `null` bila user mengosongkannya dari edit replay) pada `POST /api/v1/generate-script`, lalu menyegarkan `loadHistory()` / `suiteStoriesCache`.
  - Perbarui `loadHistoryToBuilder()` untuk mengisi `#testCaseId` dan `#acSelect` dari `currentViewedHistory`.
  - Perbarui `renderFolderTree()`:
    - Pada setiap `.suite-row`, tambah tombol **`+ User Story`** (`openCreateStoryModal(s.id, event)`).
    - Saat suite di-expand (`isSExpanded`):
      - Jika `stories.length === 0`: render daftar scenario langsung di bawah Suite persis seperti perilaku sekarang (`scenarioRowHtml(...)` dengan kontrol reorder).
      - Jika `stories.length > 0`: render daftar **User Story** (dengan tombol `+ AC`, `Edit`, `Hapus`), di dalamnya **Acceptance Criteria** (dengan tombol `+ Scenario` / badge status terhubung + `Edit` + `Hapus`), dan di bawah tiap AC tampilkan 1 Scenario yang tertaut (atau teks `(Belum ada scenario)`). Skenario di suite tersebut yang `acId`-nya kosong/tak cocok ditampilkan di grup `"Tanpa AC"` di bawah daftar Story agar scenario lama tetap mudah diakses & dijalankan.
  - Perbarui `renderHistoryTable()` dan `handleHistorySearch()`:
    - Tampilkan badge opsional `[TC-001]` dan `[AC-01.01]` pada kolom Scenario Name, plus tombol/aksi ringkas edit traceability (`Edit TC / AC`).
    - Ikutkan `h.testCaseId` dan info AC/Story terkait dalam pencocokan `historySearchQuery`.

- [ ] **Step 4: Verifikasi build & smoke-check UI secara manual / sintaks JS**
  Run: `npm run build && node --check public/js/app.js`
  Expected: Build TypeScript lulus dan `node --check public/js/app.js` exit code 0 (zero syntax error).

- [ ] **Step 5: Commit Task 5**
  ```bash
  git add public/index.html public/css/style.css public/js/app.js
  git commit -m "feat(ui): add suite User Story > AC > Scenario tree, builder fields, and history traceability"
  ```

---

### Task 6: Frontend Run Suite Progress & Summary Hierarkis, Full Bilingual ID/EN & Final Verification

**Files:**
- Modify: `public/js/app.js`
- Modify: `package.json`
- Modify: `scripts/test-traceability.js`

**Interfaces:**
- Consumes NDJSON stream `start` (`projectName`, `suiteName`, `storyGroups`, `scenarios`), `scenario_start`, `scenario_done`, `done` dari `POST /api/v1/suites/:suiteId/run`.

- [ ] **Step 1: Perbarui `openSuiteProgress()` dan `showRunSuiteResult()` di `public/js/app.js`**
  - Jika `startEvent.storyGroups` (pada progress) atau `data.storyGroups` (pada summary) tersedia dan tidak kosong:
    - Tampilkan subheader konteks **`Project -> Suite`**.
    - Kelompokkan baris progress (`suiteProgIcon-<idx>`, `suiteProgStatus-<idx>`) dan baris hasil ringkasan berdasarkan **`User Story -> Acceptance Criteria -> Scenario`** (+ badge `TC ID` jika ada), lengkap dengan blok evidence yang sama seperti sekarang (`stepsBlock`, `errorBlock`, `shotBlock`, `View Report`, `HTML`, `PDF`).
    - Untuk AC di `storyGroups` yang tidak memiliki scenario (`scenarioName === null` atau tidak ada di `results`), tampilkan baris netral **`Belum ada scenario`** dengan indikator abu-abu/netral.
    - Tampilkan grup **`Tanpa AC`** jika ada hasil scenario di `results` yang tidak terikat ke AC manapun.
  - Jika `storyGroups` kosong (Suite tidak memakai User Story): tetap gunakan layout flat seperti sekarang (ditambah header `Project -> Suite` dan badge `TC ID` opsional bila scenario memiliki `testCaseId`).

- [ ] **Step 2: Lengkapi kamus terjemahan `APP_I18N.en` dan `APP_I18N.id` di `public/js/app.js`**
  Tambahkan seluruh key UI baru (label, placeholder, tombol modal, tooltip, pesan Tree `Belum ada scenario`, `Tanpa AC`, tombol `+ User Story`, `+ AC`, `+ Scenario`, `Test Case ID`, label progress & summary Run Suite) secara seimbang di blok `en` dan `id` agar toggle bahasa `ID`/`EN` menerjemahkan 100% komponen baru.

- [ ] **Step 3: Tambah check DOM/i18n di `scripts/test-traceability.js` & daftarkan ke script `test` pada `package.json`**
  Tambahkan assertion di `scripts/test-traceability.js` untuk memastikan `public/index.html` memuat `#testCaseId`, `#acSelect`, `#storyFormModal`, `#criterionFormModal`, dan `#editTraceabilityModal`, serta key traceability baru tersedia lengkap di `APP_I18N.en` maupun `APP_I18N.id` di `public/js/app.js`. Daftarkan `&& node scripts/test-traceability.js` ke script `"test"` di `package.json`.

- [ ] **Step 4: Jalankan build, lint/syntax check, dan full test suite (`npm test`)**
  Run:
  ```bash
  node --check public/js/app.js
  npm test
  ```
  Expected: `npm run build` sukses dan **seluruh** test script (termasuk `test-suites.js`, `test-high-security.js`, `test-traceability.js`) lulus dengan exit code 0.

- [ ] **Step 5: Verifikasi visual & fungsional di browser lokal (jika DB dev/Supabase tersedia saat eksekusi)**
  Jalankan server lokal dan uji flow:
  1. Suite tanpa User Story tetap normal.
  2. Buat User Story -> tambah beberapa AC -> buat Scenario dari baris AC + isi `Test Case ID` -> Run Suite -> cek modal progress, modal ringkasan (`Project -> User Story -> AC -> Scenario` + evidence), dan export HTML/PDF.
  3. Toggle bahasa `ID` / `EN` dan dark/light theme.

- [ ] **Step 6: Commit Task 6**
  ```bash
  git add public/js/app.js package.json scripts/test-traceability.js
  git commit -m "feat(suite-run): render Project > User Story > AC > Scenario hierarchy and ID/EN copy"
  ```
