-- Migration 029: B2B LinkedIn Creator Vertikale (inspiriert von Naano)
-- Fuegt optionale B2B-LinkedIn-Steckbrief-Felder auf creator_profiles hinzu und
-- schaltet 'linkedin' als vollwertige Submission-Plattform fuer Kampagnen frei.

ALTER TABLE creator_profiles
  ADD COLUMN IF NOT EXISTS is_b2b_creator boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS b2b_role text,
  ADD COLUMN IF NOT EXISTS b2b_icp_audience text,
  ADD COLUMN IF NOT EXISTS linkedin_post_rate_eur integer
    CHECK (linkedin_post_rate_eur IS NULL OR linkedin_post_rate_eur >= 0),
  ADD COLUMN IF NOT EXISTS linkedin_followers integer
    CHECK (linkedin_followers IS NULL OR linkedin_followers >= 0);
-- statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_creator_profiles_b2b
  ON creator_profiles (is_b2b_creator)
  WHERE status = 'active' AND is_b2b_creator = true;
-- statement-breakpoint
ALTER TABLE brand_campaign_submissions
  DROP CONSTRAINT IF EXISTS brand_campaign_submissions_platform_check;
-- statement-breakpoint
ALTER TABLE brand_campaign_submissions
  ADD CONSTRAINT brand_campaign_submissions_platform_check
  CHECK (platform IN ('tiktok', 'instagram', 'youtube', 'linkedin', 'other'));
-- statement-breakpoint
INSERT INTO schema_migrations (version)
VALUES ('029_b2b_linkedin_creators')
ON CONFLICT (version) DO NOTHING;
