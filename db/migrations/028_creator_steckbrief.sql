-- Migration 028: Moderner StudiVZ-Steckbrief (Opt-in oeffentliches Media-Kit, Motto & "Meine Gruppen")
-- Standardmaessig deaktiviert (public_steckbrief_enabled = false): Creator aktivieren ihre teilbare
-- Steckbrief-URL (/c/[publicId]) bewusst per Opt-in im Konto.

ALTER TABLE creator_profiles
  ADD COLUMN IF NOT EXISTS public_steckbrief_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS steckbrief_motto text,
  ADD COLUMN IF NOT EXISTS steckbrief_groups text[] NOT NULL DEFAULT ARRAY[]::text[];
-- statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_creator_profiles_public_steckbrief
  ON creator_profiles (public_id)
  WHERE status = 'active' AND public_steckbrief_enabled = true;
-- statement-breakpoint
INSERT INTO schema_migrations (version)
VALUES ('028_creator_steckbrief')
ON CONFLICT (version) DO NOTHING;
