-- Migration 032: Cached OAuth-Profilmetadaten (Avatar, Bio, Stats, letzte Videos) pro Social-Account
-- Wird niemals in creator_search_public exponiert; dient der privaten Profil- & Review-Ansicht in /konto.

ALTER TABLE creator_social_accounts
  ADD COLUMN IF NOT EXISTS oauth_profile_meta JSONB NOT NULL DEFAULT '{}'::jsonb;
-- statement-breakpoint

INSERT INTO schema_migrations (version)
VALUES ('032_tiktok_profile_metadata')
ON CONFLICT (version) DO NOTHING;
