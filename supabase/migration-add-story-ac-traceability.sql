-- ============================================================
-- Migration: Optional User Stories, Acceptance Criteria & Test Case ID
-- Extends Suite hierarchy cleanly without breaking existing scenarios:
--   Project (folders) -> Suite (suites) -> User Story -> Acceptance Criteria -> Scenario (flow_history)
-- Scenarios without AC (ac_id IS NULL) and Suites without User Stories remain valid.
-- Note: flow_history.ac_id is intentionally NOT DB-UNIQUE because replay runs
-- (saveAsNewHistory = true) insert additional rows for the same scenario identity;
-- the 1 AC = 1 active scenario rule is enforced in application logic.
-- ============================================================

-- 1. USER STORIES TABLE (optional BA grouping inside a suite)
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

ALTER TABLE user_stories ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role full access on user_stories" ON user_stories;
CREATE POLICY "Service role full access on user_stories"
  ON user_stories FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- 2. ACCEPTANCE CRITERIA TABLE (optional items inside a user story)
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

ALTER TABLE acceptance_criteria ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role full access on acceptance_criteria" ON acceptance_criteria;
CREATE POLICY "Service role full access on acceptance_criteria"
  ON acceptance_criteria FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

-- 3. OPTIONAL TRACEABILITY COLUMNS ON FLOW HISTORY (scenarios)
ALTER TABLE flow_history
  ADD COLUMN IF NOT EXISTS ac_id UUID REFERENCES acceptance_criteria(id) ON DELETE SET NULL;

ALTER TABLE flow_history
  ADD COLUMN IF NOT EXISTS test_case_id TEXT;

CREATE INDEX IF NOT EXISTS idx_flow_history_ac_id ON flow_history (ac_id);

-- 4. OPTIONAL TRACEABILITY SNAPSHOT COLUMNS ON SUITE RUNS
ALTER TABLE suite_runs
  ADD COLUMN IF NOT EXISTS project_name TEXT;

ALTER TABLE suite_runs
  ADD COLUMN IF NOT EXISTS story_groups JSONB;

NOTIFY pgrst, 'reload schema';
