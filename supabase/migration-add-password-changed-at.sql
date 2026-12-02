-- Track password change timestamp for invalidating pre-reset JWT sessions
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ;
