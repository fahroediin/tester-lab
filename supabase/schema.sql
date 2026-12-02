-- ============================================================
-- Supabase Schema for Tester Lab
-- Run this in Supabase SQL Editor (Dashboard > SQL Editor)
-- ============================================================

-- 1. USERS TABLE
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  password_changed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ;

-- Index for fast username lookups
CREATE INDEX IF NOT EXISTS idx_users_username ON users (LOWER(username));

-- Enforce one account per email, case-insensitively (AC-01.12 / AC-01.13).
-- The register route also checks this in app code; this index is the DB-level
-- backstop against a race or a direct insert.
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email_lower ON users (LOWER(email));

-- 1b. FOLDERS / PROJECTS TABLE (per-user project folders that group test suites)
CREATE TABLE IF NOT EXISTS folders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- A user cannot have two folders/projects with the same name (case-insensitive)
  CONSTRAINT uq_folders_user_name UNIQUE (user_id, name)
);

CREATE INDEX IF NOT EXISTS idx_folders_user_id ON folders (user_id);

-- 1c. SUITES TABLE (test suites that belong to a project/folder)
CREATE TABLE IF NOT EXISTS suites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- US-15: ordered scenario names for Run Suite execution order (per name).
  scenario_order JSONB NOT NULL DEFAULT '[]'::jsonb,
  -- A project cannot have two suites with the same name
  CONSTRAINT uq_suites_project_name UNIQUE (project_id, name)
);

CREATE INDEX IF NOT EXISTS idx_suites_project_id ON suites (project_id);

-- Idempotent migration for existing databases (adds scenario_order if missing).
ALTER TABLE suites ADD COLUMN IF NOT EXISTS scenario_order JSONB NOT NULL DEFAULT '[]'::jsonb;

-- 1d. USER STORIES TABLE (optional BA grouping inside a suite)
CREATE TABLE IF NOT EXISTS user_stories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  suite_id UUID NOT NULL REFERENCES suites(id) ON DELETE CASCADE,
  code TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  narrative TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_stories_suite_id
  ON user_stories (suite_id, sort_order, created_at);

-- 1e. ACCEPTANCE CRITERIA TABLE (optional items inside a user story)
CREATE TABLE IF NOT EXISTS acceptance_criteria (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_story_id UUID NOT NULL REFERENCES user_stories(id) ON DELETE CASCADE,
  code TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_acceptance_criteria_story_id
  ON acceptance_criteria (user_story_id, sort_order, created_at);

-- 2. FLOW HISTORY TABLE (test scenarios)
CREATE TABLE IF NOT EXISTS flow_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  username TEXT NOT NULL,
  folder_id UUID REFERENCES folders(id) ON DELETE SET NULL,
  suite_id UUID REFERENCES suites(id) ON DELETE SET NULL,
  ac_id UUID REFERENCES acceptance_criteria(id) ON DELETE SET NULL,
  test_case_id TEXT,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT now(),
  test_suite TEXT NOT NULL DEFAULT '',
  target_url TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'GENERATED' CHECK (status IN ('GENERATED', 'RUNNING', 'SUCCESS', 'FAILED')),
  generated_code TEXT NOT NULL DEFAULT '',
  resolved_steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  raw_dsl JSONB,
  video_url TEXT,
  run_logs TEXT,
  duration_ms INTEGER
);

-- Index for fast user history lookups
CREATE INDEX IF NOT EXISTS idx_flow_history_user_id ON flow_history (user_id);
CREATE INDEX IF NOT EXISTS idx_flow_history_folder_id ON flow_history (folder_id);
CREATE INDEX IF NOT EXISTS idx_flow_history_suite_id ON flow_history (suite_id);
CREATE INDEX IF NOT EXISTS idx_flow_history_ac_id ON flow_history (ac_id);
CREATE INDEX IF NOT EXISTS idx_flow_history_timestamp ON flow_history (timestamp DESC);

-- Migration for existing databases: add folder_id, suite_id, ac_id, and test_case_id if the table predates them
ALTER TABLE flow_history ADD COLUMN IF NOT EXISTS folder_id UUID REFERENCES folders(id) ON DELETE SET NULL;
ALTER TABLE flow_history ADD COLUMN IF NOT EXISTS suite_id UUID REFERENCES suites(id) ON DELETE SET NULL;
ALTER TABLE flow_history ADD COLUMN IF NOT EXISTS ac_id UUID REFERENCES acceptance_criteria(id) ON DELETE SET NULL;
ALTER TABLE flow_history ADD COLUMN IF NOT EXISTS test_case_id TEXT;

-- 3. ACTIVITY LOGS TABLE
CREATE TABLE IF NOT EXISTS activity_logs (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  username TEXT NOT NULL,
  action TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  timestamp TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Index for fast time-based retrieval
CREATE INDEX IF NOT EXISTS idx_activity_logs_timestamp ON activity_logs (timestamp DESC);

-- 4. APP CONFIG TABLE (single-row config pattern)
CREATE TABLE IF NOT EXISTS app_config (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  sample_test_suite TEXT NOT NULL DEFAULT '',
  sample_target_url TEXT NOT NULL DEFAULT '',
  sample_steps JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Insert default row if not exists
INSERT INTO app_config (id, sample_test_suite, sample_target_url, sample_steps)
VALUES (1, '', '', '[]'::jsonb)
ON CONFLICT (id) DO NOTHING;

-- 5. FEEDBACKS TABLE
CREATE TABLE IF NOT EXISTS feedbacks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  timestamp TIMESTAMPTZ NOT NULL DEFAULT now(),
  type TEXT NOT NULL,
  details TEXT NOT NULL,
  attachment TEXT
);

-- Index for time-based retrieval
CREATE INDEX IF NOT EXISTS idx_feedbacks_timestamp ON feedbacks (timestamp DESC);

-- 6. API KEYS TABLE
CREATE TABLE IF NOT EXISTS api_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Default API Key',
  key_hash TEXT NOT NULL UNIQUE,
  key_prefix TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ
);

-- Index for fast key lookup and user listing
CREATE INDEX IF NOT EXISTS idx_api_keys_hash ON api_keys (key_hash);
CREATE INDEX IF NOT EXISTS idx_api_keys_user ON api_keys (user_id);

-- 7. API KEY USAGE LOGS TABLE
CREATE TABLE IF NOT EXISTS api_key_usage_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  api_key_id UUID REFERENCES api_keys(id) ON DELETE SET NULL,
  key_name TEXT,
  user_id TEXT NOT NULL,
  endpoint TEXT NOT NULL, -- 'generate-script' | 'run-test'
  status TEXT NOT NULL, -- 'generated' | 'success' | 'failed'
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_api_key_usage_key ON api_key_usage_logs (api_key_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_api_key_usage_user ON api_key_usage_logs (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_api_key_usage_status ON api_key_usage_logs (status);


-- ============================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================

-- Enable RLS on all tables
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE suites ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_stories ENABLE ROW LEVEL SECURITY;
ALTER TABLE acceptance_criteria ENABLE ROW LEVEL SECURITY;
ALTER TABLE flow_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE feedbacks ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_key_usage_logs ENABLE ROW LEVEL SECURITY;

-- USERS: Service role can do everything (server-side operations)
CREATE POLICY "Service role full access on users"
  ON users FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- FOLDERS: Service role can do everything
CREATE POLICY "Service role full access on folders"
  ON folders FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- SUITES: Service role can do everything
CREATE POLICY "Service role full access on suites"
  ON suites FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- USER STORIES: Service role can do everything
CREATE POLICY "Service role full access on user_stories"
  ON user_stories FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ACCEPTANCE CRITERIA: Service role can do everything
CREATE POLICY "Service role full access on acceptance_criteria"
  ON acceptance_criteria FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- FLOW HISTORY: Service role can do everything
CREATE POLICY "Service role full access on flow_history"
  ON flow_history FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- ACTIVITY LOGS: Service role can do everything
CREATE POLICY "Service role full access on activity_logs"
  ON activity_logs FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- APP CONFIG: Service role can do everything
CREATE POLICY "Service role full access on app_config"
  ON app_config FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- FEEDBACKS: Service role can do everything
CREATE POLICY "Service role full access on feedbacks"
  ON feedbacks FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- API KEYS: Service role can do everything
CREATE POLICY "Service role full access on api_keys"
  ON api_keys FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- API KEY USAGE LOGS: Service role can do everything
CREATE POLICY "Service role full access on api_key_usage_logs"
  ON api_key_usage_logs FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);


-- ============================================================
-- SUPABASE STORAGE BUCKETS (FEEDBACK ATTACHMENTS & TEST VIDEOS)
-- ============================================================
-- Run this separately or via Supabase Dashboard > Storage:

-- 1. Feedback Attachments Bucket (Private / Protected)
INSERT INTO storage.buckets (id, name, public)
VALUES ('feedback-attachments', 'feedback-attachments', false)
ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public;

-- 2. Test Execution Videos Bucket (Private / Protected)
INSERT INTO storage.buckets (id, name, public)
VALUES ('test-videos', 'test-videos', false)
ON CONFLICT (id) DO UPDATE SET public = EXCLUDED.public;

-- Service role has full unrestricted access on all storage objects
DROP POLICY IF EXISTS "Service role full access on storage objects" ON storage.objects;
CREATE POLICY "Service role full access on storage objects"
  ON storage.objects FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);
