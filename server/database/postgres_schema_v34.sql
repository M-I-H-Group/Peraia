-- Peraia PostgreSQL schema v34: complete account compatibility and
-- web training-consent columns required by current account flows.
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS profile_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS onboarding_json TEXT NOT NULL DEFAULT '{"completed":false}';
ALTER TABLE public.user_preferences
  ADD COLUMN IF NOT EXISTS training_consent INTEGER NOT NULL DEFAULT 0;
