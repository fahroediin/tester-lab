# Tester Lab: Non-LLM Automated Test Script Generator

[![License: Proprietary](https://img.shields.io/badge/License-Proprietary_Commercial-0f172a.svg)](LICENSE)
![Node](https://img.shields.io/badge/Node-18%2B-brightgreen.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6.svg)

**Sistem Generator Script Testing Otomatis Berbasis Rule & Heuristic DOM Matching (Deterministik, Tanpa LLM)**

`tester-lab` adalah engine otomatisasi pengujian *end-to-end* yang menghasilkan script test secara otomatis berdasarkan file skenario aturan bisnis (**JSON / YAML DSL**), tanpa bergantung pada Large Language Model (LLM). Engine ini secara bawaan mendukung berbagai framework industri terkemuka: **Playwright (TypeScript & JavaScript), Cypress, Selenium (Python), Selenium (Java / TestNG), Robot Framework, dan Katalon Studio (Groovy)**.

Selain generasi, Tester Lab juga mengimpor test yang sudah ada (termasuk **proyek Katalon Studio**) kembali menjadi langkah scenario, sehingga test lama dipakai ulang tanpa menyusun ulang dari nol.

---

## Mengapa Tanpa LLM?

1. **Deterministik & 100% Konsisten:** Hasil generasi script selalu identik untuk input bisnis yang sama. Tidak ada risiko halusinasi selector, kesalahan sintaks, atau perubahan perilaku acak.
2. **Kepatuhan Privasi & Keamanan Data (Zero Data Leakage):** Struktur DOM internal, atribut halaman, dan data rahasia tidak pernah dikirim ke API kecerdasan buatan pihak ketiga.
3. **Performa Tinggi (< 1 Detik):** Ekstraksi dan pencocokan heuristik berbasis memori lokal berjalan dalam hitungan milidetik, jauh lebih cepat dibanding latensi inferensi LLM.
4. **Biaya Operasional Nol (Zero Token/API Cost):** Tanpa langganan API berulang, tanpa kuota token bulanan.

---

## Fitur Utama

- **Deterministic 6-Tier Scoring Matrix:** Pencocokan label ke elemen DOM interaktif dengan bobot prioritas teruji (*Test ID -> Associated Label -> ARIA Role & Accessible Name -> InnerText -> Placeholder/Aria-Label -> Fuzzy Levenshtein*).
- **Multi-Framework Code Transpiler:** Transpilasi otomatis ke **Playwright (TS/JS)**, **Cypress**, **Selenium Python**, **Selenium Java (TestNG)**, **Robot Framework**, dan **Katalon Studio (Groovy)** terformat rapi via Prettier AST. Output non-Playwright dijaga agar tidak dieksekusi langsung di server (hanya diunduh).
- **Katalon Project Import (.zip):** Impor proyek Katalon Studio dalam bentuk arsip `.zip`. Sistem mendeteksi test case di folder `Scripts/` maupun `Test Cases/`, meminta pengguna memilih satu bila proyek memuat lebih dari satu, dan me-resolve selector langsung dari **Object Repository (`.rs`)** menjadi selector semantik Tester Lab (prioritas *placeholder -> id -> name -> text -> selectorCollection CSS -> xpath*). Field `setEncryptedText` dikosongkan dan ditandai untuk diisi manual (nilai terenkripsi Katalon tidak bisa didekripsi di luar Katalon Studio), dan konstruksi yang tidak bisa dikonversi (`callTestCase`, `CustomKeywords`) ditandai, bukan dibuang diam-diam.
- **File Import (.groovy / .json / .yaml / spec):** Impor scenario dari file JSON, YAML, spec Playwright (`.spec.ts`/`.spec.js`), atau file Katalon `.groovy` tunggal (tahan format Katalon Studio asli: `findTestObject`, `FailureHandling`, `GlobalVariable`). Arsip dan tipe file yang tidak didukung (mis. `.rar`) ditolak dengan pesan yang jelas, bukan diproses sebagai teks mentah.
- **Dry-Run & Self-Healing Engine:** Validasi headless langsung pasca-generasi dengan kemampuan *auto-healing* ke kandidat Rank-2 jika selector pertama gagal.
- **Interaction Recorder (Point-and-Click DSL Capture):** Rekam interaksi langsung pada situs target yang dimuat melalui *reverse-proxy* ber-guard SSRF. Agen perekam yang diinjeksi menangkap aksi `click`/`fill` pengguna, menggabungkan langkah `fill` beruntun pada field yang sama, dan mengubahnya menjadi step DSL siap-generate — tanpa perlu menulis skenario manual.
- **Web Workspace & Interactive Admin Portal:** UI modern responsif dengan Scenario Builder, Interaction Recorder, Flow History + video playback, Feedback Reporting, API Key Management, dan Admin Control Center.
- **Enterprise-Grade Security:**
  - **API Key Masking & SHA-256 Hashing:** Penyimpanan hash kriptografis aman, raw key hanya ditampilkan sekali saat pembuatan, dan prefix di-mask (`tl_live_xxxx...yyyy`).
  - **Dual Authentication Middleware:** Mendukung JWT Bearer Token dan `X-API-Key` dengan Role-Based Access Control (Admin / User) & User Status Approval (`pending`, `approved`, `rejected`).
  - **AST/Regex Code Sanitizer:** Memblokir eksekusi kode berbahaya (`fs`, `child_process`, `eval`, `process.env`) sebelum dieksekusi — berlaku pada jalur `/run-test` maupun dry-run.
  - **SSRF Outbound Guard:** Setiap target *reverse-proxy* recorder divalidasi via `assertSafeProxyUrl()` yang menolak URL non-http(s), hostname internal, serta rentang IP privat/reserved (termasuk metadata cloud `169.254.169.254`), sebelum & sesudah redirect.
  - **Private Storage Buckets & Signed URL:** Bucket Supabase Storage (`test-videos`, `feedback-attachments`) bersifat *private*; aset hanya disajikan lewat *signed URL* berumur pendek yang di-*re-sign* saat dibaca — tidak ada URL publik yang dipersistkan.
  - **PostgreSQL Row Level Security (RLS):** Seluruh tabel database diamankan dan diisolasi dengan hak akses `TO service_role`.
- **Resource Concurrency Control:** In-memory queue manager untuk membatasi eksekusi paralel Playwright dan browser crawler guna mencegah *resource exhaustion*.
- **Flexible DSL Support:** Mendukung format file konfigurasi skenario **JSON** dan **YAML** dengan normalisasi otomatis.

---

## Arsitektur & Pipeline Sistem

Skenario DSL dapat ditulis manual (JSON/YAML) **atau** dihasilkan otomatis oleh
**Interaction Recorder** — pengguna merekam klik & isian pada situs target yang
dimuat lewat *reverse-proxy* ber-guard SSRF, dan aksinya dikonversi menjadi step
DSL. Setelah DSL terbentuk, pipeline deterministik berikut yang berjalan:

```
[ DSL Manual (JSON / YAML)  ─┐
[ Interaction Recorder ]  ───┴──► [ Business Rule DSL ]
               │
               ▼
    1. Zod DSL Validator & Normalizer (src/validator/dsl-validator.ts)
               │
               ▼
    2. State-Transition DOM Extractor (src/crawler/dom-extractor.ts)
       - Headless Playwright Chromium Crawler
       - Ekstraksi elemen interaktif, accessibility tree, & bounding box
               │
               ▼
    3. Heuristic Scoring & Matcher Engine (src/matcher/heuristic-matcher.ts)
       - 6 Deterministik Heuristic Rules
       - Tag suitability filtering & coordinate disambiguation
               │
               ▼
    4. Selector Strategy Resolver (src/matcher/selector-resolver.ts)
       - getByTestId, getByLabel, getByRole, getByPlaceholder, getByText, locator
               │
               ▼
    5. Multi-Framework Code Generator (src/generator/code-generator.ts)
       - Handlebars Templates (Playwright TS/JS, Cypress, Selenium Python,
         Selenium Java/TestNG, Robot, Katalon Groovy)
       - Format kode otomatis via Prettier
               │
               ▼
    6. Dry-Run & Self-Healing Engine (src/validator/dry-run-engine.ts)
       - Headless test execution validation
       - Auto-healing fallback ke Rank 2 candidate jika selector bermasalah
               │
               ▼
 [ Output Artifact: File Script Testing (.spec.ts / .cy.js / .py / .java / .robot / .groovy) ]
```

---

## Matriks Skoring Heuristik

Pencocokan elemen dilakukan menggunakan matriks bobot deterministik untuk memilih *locator strategy* paling stabil:

| Prioritas | Kriteria / Rule | Skor | Strategi Locator | Deskripsi & Stabilitas |
| :---: | :--- | :---: | :--- | :--- |
| **1** | **Direct Test ID Match** | **100** | `page.getByTestId(...)` | Match exact `data-testid`, `data-test`, `id-test`. Paling kebal perubahan UI. |
| **2** | **Associated Label Match** | **85 – 90** | `page.getByLabel(...)` | Match `<label for="...">` atau wrapper label langsung. Standar aksesibilitas tinggi. |
| **3** | **ARIA Role & Name Match** | **75 – 88** | `page.getByRole(...)` | Match semantik ARIA role (`button`, `textbox`, `combobox`) + accessible name. |
| **4** | **Visual Text / Value Match** | **60 – 85** | `page.getByText(...)` | Match teks visual yang terlihat di layar (`innerText`). |
| **5** | **Placeholder / Aria-Label** | **65 – 80** | `page.getByPlaceholder(...)` | Match atribut `placeholder` atau `aria-label` pada elemen input. |
| **6** | **Fuzzy Levenshtein Match** | **30 – 50** | `page.locator('text=...')` | Toleransi perbedaan ejaan ringan / dynamic prefix. |

---

## Prasyarat & Instalasi

### Prasyarat
- **Node.js**: `v18.x` atau `v20+` LTS
- **NPM**: `v9.x` atau `v10+`

### 1. Clone Repositori & Install Dependensi
```bash
git clone https://github.com/fahroediin/tester-lab.git
cd tester-lab
npm install
```

### 2. Install Browser Binary Playwright
```bash
npx playwright install chromium
```

### 3. Konfigurasi Environment (`.env`)
Salin template `.env.example` ke `.env`:
```bash
cp .env.example .env
```
Sesuaikan konfigurasi environment:
```env
PORT=3000
HOST=0.0.0.0

# Super Admin Account Bootstrap
ADMIN_USERNAME=admin
ADMIN_EMAIL=admin@testerlab.com
ADMIN_PASSWORD=AdminPassword123!

# JWT Secret
JWT_SECRET=tester-lab-jwt-secret-key-2026-secure

# Concurrency & Playwright Timeouts
PLAYWRIGHT_TIMEOUT=120000
MAX_CONCURRENT_TESTS=3
MAX_CONCURRENT_GENERATIONS=5
MAX_QUEUE_LENGTH=0   # 0 = antrean tak dibatasi; isi angka untuk menolak kelebihan beban (HTTP 503)

# Supabase Credentials (PostgreSQL & Storage)
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# API Key Usage Reset Cycle (hari)
API_KEY_USAGE_RESET_DAYS=30
```

### 4. Build Project
```bash
npm run build
```

---

## Tuning Kapasitas & Infrastruktur

Beban berat Tester Lab **bukan dari jumlah user yang login**, melainkan dari **jumlah test yang berjalan bersamaan** — sebab setiap run meluncurkan proses Playwright + browser Chromium headless sungguhan. Karena itu kapasitas diatur lewat batas konkurensi, bukan jumlah pengguna.

### Variabel yang mengatur kapasitas

| Variabel | Default | Arti |
|---|---|---|
| `MAX_CONCURRENT_TESTS` | `3` | Jumlah run test (Chromium) yang berjalan **serentak**. Sisanya antre. |
| `MAX_CONCURRENT_GENERATIONS` | `5` | Jumlah proses generate (crawler DOM) yang berjalan serentak. |
| `MAX_QUEUE_LENGTH` | `0` (tak dibatasi) | Maksimum tugas **menunggu** di antrean. Saat semua slot sibuk **dan** antrean penuh, permintaan baru ditolak cepat dengan **HTTP 503** alih-alih menumpuk tanpa batas. |
| `PLAYWRIGHT_TIMEOUT` | `120000` | Batas waktu (ms) per run. Run lama menahan slot konkurensi lebih lama. |

> Perubahan `.env` hanya terbaca saat **startup** — restart server setelah mengubahnya.

### Estimasi beban per run

Satu run aktif (Chromium headless + Node runner + rekam video 1280×720) memakai **±0,5–0,8 GB RAM**. Jadi RAM minimum ≈ `(MAX_CONCURRENT_TESTS × ~0,7 GB) + ~0,5 GB (app) + ~1 GB (OS)`.

### Rekomendasi spek server

Asumsi: dari sejumlah user aktif, hanya sebagian menekan "Run" di saat bersamaan.

| Skala | vCPU | RAM | Saran konkurensi | Cocok untuk |
|---|---|---|---|---|
| Hemat (POC/internal) | 2–4 | **4 GB** | `TESTS=3` (default) | ~10 user, antrean beberapa detik wajar |
| Nyaman ⭐ | 4 | **8 GB** | `TESTS=5`, `GENERATIONS=6`, `QUEUE_LENGTH=20` | **~10 user paralel** |
| Lega / siap tumbuh | 8 | **16 GB** | `TESTS=6–8`, `QUEUE_LENGTH=40` | >10 user atau test multi-tab berat |

Contoh `.env` untuk tingkat **Nyaman**:
```env
MAX_CONCURRENT_TESTS=5
MAX_CONCURRENT_GENERATIONS=6
MAX_QUEUE_LENGTH=20
```

### Catatan penting

- **Chromium Playwright wajib terpasang** di server (lihat langkah 2). Tanpa itu, run & generate gagal.
- **Penyimpanan berat (DB + video/screenshot) ada di Supabase**, bukan di server aplikasi — pantau kuota storage Supabase seiring bertambahnya riwayat run.
- **Nginx `client_max_body_size` ≥ `20m`** diperlukan agar lampiran feedback (base64) tidak kena error 413 (lihat `deploy/nginx-*.conf.example`).
- **`MAX_QUEUE_LENGTH` sebaiknya kelipatan kecil dari konkurensi** (mis. 4× `MAX_CONCURRENT_TESTS`). Terlalu kecil = user sering kena 503; terlalu besar = antrean panjang & latensi tinggi saat beban puncak.

### Validasi kapasitas (load test)

Untuk memverifikasi batas konkurensi bekerja di server nyata sebelum menentukan spek, tersedia skrip load test yang mensimulasikan N user menjalankan **Run Suite bersamaan** dan mengukur puncak run serentak, antrean (FIFO), serta penolakan 503:

```bash
BASE_URL=http://localhost:3000 \
API_KEY=tl_live_xxxxx \
USERS=10 \
node scripts/load-test-run-suite.js [SUITE_ID]
```

Skrip menembak server sungguhan (tiap run menjalankan Chromium) — **jalankan di server uji/staging, bukan produksi saat jam sibuk**. Jika `SUITE_ID` tak diberikan, skrip mencoba menemukan suite berisi scenario lewat API. Bandingkan nilai **"PUNCAK run serentak"** pada output dengan `MAX_CONCURRENT_TESTS` yang di-set: bila mendekati dan sebagian user "menunggu antre", Skema B (Run Suite lewat queue) bekerja.

---

## Penggunaan CLI (`test-gen`)

Tester Lab menyediakan CLI mandiri untuk generasi cepat dari terminal:

### 1. Generasi Script dari File JSON atau YAML
```bash
# Menggunakan file JSON
node dist/cli/index.js generate --config ./examples/login-flow.json --out ./tests/login.spec.ts

# Menggunakan file YAML
node dist/cli/index.js generate --config ./tests/DEV_TERRAL.yaml --out ./tests/dev_terral.spec.ts
```

### 2. Generasi dengan Verifikasi Otomatis (Dry-Run)
```bash
node dist/cli/index.js generate --config ./examples/login-flow.json --out ./tests/login.spec.ts --dry-run
```

### 3. Inspeksi Elemen DOM dari Target URL
```bash
node dist/cli/index.js inspect --url https://example.com/login
```

---

## Format DSL Input

### Contoh JSON DSL (`login-flow.json`):
```json
{
  "testSuite": "Login Authentication Flow",
  "targetUrl": "https://example.com/login",
  "framework": "playwright",
  "language": "typescript",
  "steps": [
    {
      "step": 1,
      "action": "fill",
      "targetLabel": "Email Address",
      "value": "user@example.com",
      "description": "Isi kolom email pengguna"
    },
    {
      "step": 2,
      "action": "fill",
      "targetLabel": "Password",
      "value": "SecurePass123!",
      "description": "Isi kata sandi"
    },
    {
      "step": 3,
      "action": "click",
      "targetLabel": "Sign In",
      "description": "Klik tombol sign in"
    },
    {
      "step": 4,
      "action": "assert_url",
      "expected": "/dashboard",
      "description": "Verifikasi URL beralih ke dashboard"
    }
  ]
}
```

### Contoh YAML DSL (`login-flow.yaml`):
```yaml
testSuite: Login Authentication Flow
targetUrl: https://example.com/login
framework: playwright
language: typescript
steps:
  - action: fill
    targetLabel: Email Address
    value: user@example.com
  - action: fill
    targetLabel: Password
    value: SecurePass123!
  - action: click
    targetLabel: Sign In
  - action: assert_url
    expected: /dashboard
```

---

## Menjalankan Backend Server & Web Portal

Jalankan server Express:
```bash
npm run start
```
Buka browser di `http://localhost:3000` untuk mengakses Web Workspace & Admin Console.

### Fitur Antarmuka Web:
- **Scenario Builder:** Pembuat skenario visual; import JSON/YAML, spec Playwright, file Katalon `.groovy`, atau proyek Katalon `.zip` (dengan resolusi Object Repository `.rs`); edit kode hasil generate secara inline; dan eksekusi generasi script satu klik.
- **Interaction Recorder:** Muat situs target di dalam workspace via *reverse-proxy* ber-guard SSRF, lalu rekam klik & isian pengguna menjadi step DSL otomatis.
- **Execution History:** Riwayat lengkap skenario yang digenerasi beserta log eksekusi dan pemutar rekaman video Playwright.
- **API Key Management:** Pembuatan dan pencabutan API key dengan ringkasan status hit (`generated`, `success`, `failed`).
- **Admin Control Panel:**
  - Persetujuan & penolakan pendaftaran pengguna (`pending`, `approved`, `rejected`).
  - Ringkasan aktivitas sistem & audit log.
  - Manajemen feedback dan unduhan lampiran pengguna.
  - Statistik agregat penggunaan API Key secara *real-time*.

---

## REST API Reference

| Endpoint | Method | Autentikasi | Deskripsi |
| :--- | :---: | :---: | :--- |
| `/api/v1/auth/register` | `POST` | Public | Mendaftarkan akun baru (status awal: `pending`). |
| `/api/v1/auth/login` | `POST` | Public | Login pengguna, mengembalikan JWT token. |
| `/api/v1/auth/me` | `GET` | JWT / API Key | Mengambil profil user yang sedang aktif. |
| `/api/v1/generate-script` | `POST` | JWT / API Key | Menghasilkan script testing dari DSL. Wajib menyertakan `projectId` dan `suiteId` (ambil dari `GET /api/v1/projects` dan `GET /api/v1/suites?projectId=...`). |
| `/api/v1/inspect-dom` | `POST` | JWT / API Key | Mengambil daftar elemen kandidat interaktif dari URL target. |
| `/api/v1/run-test` | `POST` | JWT / API Key | Mengeksekusi script Playwright dan mengunggah artifact video. |
| `/api/v1/history` | `GET` | JWT / API Key | Mengambil riwayat pengujian pengguna. |
| `/api/v1/history/:id` | `GET` | JWT / API Key | Mengambil satu record riwayat beserta kode & log. |
| `/api/v1/history/:id` | `DELETE` | JWT / API Key | Menghapus record riwayat (beserta video terkait). |
| `/api/v1/api-keys` | `GET` | JWT Only | Mengambil daftar API Key pengguna beserta statistik hit. |
| `/api/v1/api-keys` | `POST` | JWT Only | Membuat API Key baru (mengembalikan raw key sekali saja). |
| `/api/v1/api-keys/:id` | `DELETE` | JWT Only | Mencabut (*revoke*) status aktif API Key. |
| `/api/v1/api-keys/:id/delete` | `DELETE` | JWT Only | Menghapus permanen record API Key. |
| `/api/v1/feedback` | `POST` | Public | Mengirim feedback dan lampiran file. |
| `/api/v1/config` | `GET` | JWT / API Key | Mengambil konfigurasi & sample scenario sistem. |
| `/api/v1/config` | `POST` | Admin Only | Memperbarui konfigurasi sistem. |
| `/api/v1/recorder/ingest` | `POST` | Public* | Ingestion step dari agen perekam (dijalankan di dalam halaman ter-proxy; validasi & rate-limit ketat). |
| `/api/v1/recorder/session/:sessionId/steps` | `GET` | JWT / API Key | Polling step yang tertangkap untuk sesi perekaman. |
| `/api/v1/recorder/session/:sessionId` | `DELETE` | JWT / API Key | Mengakhiri & membersihkan sesi perekaman. |
| `/api/v1/recorder/proxy` | `GET` | JWT / API Key | *Reverse-proxy* ber-guard SSRF untuk memuat situs target di dalam recorder. |
| `/api/v1/admin/users` | `GET` | Admin Only | Mengambil daftar seluruh pengguna dan status approval. |
| `/api/v1/admin/users/:id/approve` | `POST` | Admin Only | Menyetujui akun pendaftaran pengguna. |
| `/api/v1/admin/users/:id/reject` | `POST` | Admin Only | Menolak akun pendaftaran pengguna. |
| `/api/v1/admin/users/:id` | `DELETE` | Admin Only | Menghapus akun pengguna. |
| `/api/v1/admin/logs` | `GET` | Admin Only | Audit log aktivitas sistem (paginasi). |
| `/api/v1/admin/feedbacks` | `GET` | Admin Only | Daftar feedback pengguna beserta lampiran. |
| `/api/v1/admin/feedbacks/:id` | `DELETE` | Admin Only | Menghapus record feedback. |
| `/api/v1/admin/api-keys/stats` | `GET` | Admin Only | Statistik agregat request & hit seluruh API Key. |
| `/api/v1/admin/api-keys/logs` | `GET` | Admin Only | Log paginasi hit API Key di seluruh sistem. |

> \* `POST /recorder/ingest` sengaja tidak terautentikasi karena dipanggil dari dalam halaman pihak ketiga yang di-*proxy*. Endpoint ini divalidasi ketat (pola `sessionId`, batas ukuran field, batas step & sesi) dan hanya menulis ke buffer perekaman in-memory.

---

## Struktur Direktori

```text
tester-lab/
├── public/                     # Frontend Web Portal (HTML, CSS, Vanilla JS)
│   ├── css/style.css           # Modern Glassmorphic Design System
│   ├── js/app.js               # Web UI Logic & REST API Client
│   ├── js/recorder-agent.js    # Injected recorder agent (capture click/fill)
│   ├── admin.html              # Admin Control Center (standalone page)
│   └── index.html              # Workspace Single Page Application
├── src/
│   ├── cli/
│   │   └── index.ts            # CLI Interface (Commander.js + js-yaml)
│   ├── crawler/
│   │   ├── dom-candidate-extractor.ts  # Script ekstraksi DOM in-browser
│   │   └── dom-extractor.ts            # Headless Playwright Chromium Crawler
│   ├── generator/
│   │   └── code-generator.ts   # Handlebars Multi-Framework Transpiler
│   ├── matcher/
│   │   ├── heuristic-matcher.ts # Orchestrator pencocokan multi-step
│   │   ├── scoring-engine.ts    # 6-Tier Deterministic Scoring Engine
│   │   └── selector-resolver.ts # Playwright locator strategy mapping
│   ├── security/
│   │   ├── code-sanitizer.ts    # AST/Regex sanitizer untuk kode hasil generate
│   │   ├── sanitized-env.ts     # Env allowlist untuk eksekusi subprocess
│   │   └── url-guard.ts         # Validasi & proteksi URL target (anti-SSRF)
│   ├── server/
│   │   ├── lib/
│   │   │   └── storage-url.ts   # Signed-URL helper untuk private video bucket
│   │   ├── routes/              # Express REST API Route Handlers (< 250 baris)
│   │   │   ├── admin-routes.ts
│   │   │   ├── api-key-routes.ts
│   │   │   ├── auth-routes.ts
│   │   │   ├── config-routes.ts
│   │   │   ├── feedback-routes.ts
│   │   │   ├── history-routes.ts
│   │   │   ├── recorder-routes.ts
│   │   │   └── test-routes.ts
│   │   ├── services/
│   │   │   ├── test-runner-service.ts     # Playwright test execution & video handler
│   │   │   ├── recorder-proxy-service.ts  # SSRF-guarded recorder reverse-proxy
│   │   │   └── attachment-service.ts      # Signed-URL resolver untuk lampiran
│   │   ├── activity-log-store.ts
│   │   ├── api-key-store.ts     # API Key Store (SHA-256 hash & masked prefix)
│   │   ├── api-key-usage-helpers.ts # In-memory buffer fallback & helper
│   │   ├── api-key-usage-store.ts   # Database API Key usage metrics
│   │   ├── api-key-admin-store.ts   # Admin aggregate stats & paginated logs
│   │   ├── auth-middleware.ts   # Dual JWT & API Key authentication
│   │   ├── auth-store.ts        # Database user store adapter
│   │   ├── config-store.ts
│   │   ├── flow-history-store.ts
│   │   ├── index.ts             # Express Server Bootstrap
│   │   ├── queue-manager.ts     # Concurrency queue limiter
│   │   └── supabase-client.ts   # Supabase client singleton
│   ├── templates/               # Handlebars Code Generation Templates
│   │   ├── cypress-js.hbs
│   │   ├── katalon-groovy.hbs
│   │   ├── playwright-js.hbs
│   │   ├── playwright-ts.hbs
│   │   ├── robot-rf.hbs
│   │   ├── selenium-java.hbs
│   │   └── selenium-py.hbs
│   ├── types/
│   │   └── index.ts             # Shared Domain Types & Interfaces
│   ├── validator/
│   │   ├── dry-run-engine.ts    # Headless test verification & self-healing
│   │   └── dsl-validator.ts     # Zod DSL validation & normalizer
│   └── index.ts                 # Library programmatic API export
├── supabase/
│   └── schema.sql               # Database schema, table definitions, & RLS
├── CODING_STANDARD.md           # Standar Pengkodean & Arsitektur Resmi
├── package.json
└── tsconfig.json
```

---

## Lisensi

**Proprietary Commercial & Evaluation License** - lihat [LICENSE](LICENSE).

Repositori edisi implementasi / POC ini (`tester-lab-bpjs`) merupakan perangkat
lunak komersial berpemilik (*proprietary*, non-AGPL) milik **Imam Fahrudin**
dan didistribusikan secara resmi untuk evaluasi Proof-of-Concept maupun
implementasi enterprise melalui **PT. Perkasa Pilar Utama (PPU)**.

Ketentuan ringkas:
- Penggunaan, instalasi, atau evaluasi hanya diperbolehkan berdasarkan izin
  atau perjanjian tertulis dengan PT. Perkasa Pilar Utama / pemegang hak cipta.
- Komponen inti (*core engine*, *6-tier heuristic matcher*, *code generator*,
  modul keamanan, dan workspace UI) merupakan *Background Intellectual Property*
  milik pemegang hak cipta dan tidak dialihkan kepemilikannya kecuali disepakati
  secara tertulis.
- Tidak diperkenankan menyalin, mendistribusikan ulang, menjual ulang, atau
  mempublikasikan kode sumber tanpa otorisasi komersial resmi.

### Dependensi Pihak Ketiga & Lisensi Komersial

Dependensi library pihak ketiga di `package.json` tetap tunduk pada lisensi
permisif masing-masing (MIT, Apache-2.0, BSD, ISC). Utilitas sistem opsional
seperti `ffmpeg` (bila tersedia di container/server untuk menggabungkan rekaman
video multi-tab pada mode headed) dijalankan sebagai proses eksternal terpisah
dan tunduk pada lisensi paket OS masing-masing.

Untuk lisensi enterprise penuh (*production commercial license* / perluasan
cakupan POC), hubungi PT Perkasa Pilar Utama melalui `sales@ppu.co.id` atau
kunjungi [ppu.co.id](https://ppu.co.id/).

---

Copyright (c) 2026 Imam Fahrudin / PT. Perkasa Pilar Utama. All Rights Reserved.
