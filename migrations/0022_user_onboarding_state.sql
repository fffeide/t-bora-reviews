-- Persist onboarding completion for newly created accounts.
ALTER TABLE users ADD COLUMN has_seen_onboarding INTEGER NOT NULL DEFAULT 0 CHECK (has_seen_onboarding IN (0, 1));
-- Existing accounts predate the guided setup flow and should not be forced through it.
UPDATE users SET has_seen_onboarding = 1;
