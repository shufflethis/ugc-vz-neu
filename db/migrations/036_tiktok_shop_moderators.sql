-- Migration 036: TikTok Shop Live-Moderatoren / Live-Hosts Vertikale
-- Fuegt optionale Live-Moderator-Felder auf creator_profiles hinzu, damit Creator
-- sich im Steckbrief (/konto) fuer bezahlte TikTok Shop Livestreams (Remote oder Studio)
-- mit Stundensatz, Provisions-Option, Sprachen, Branchen und Showreel platzieren koennen.

ALTER TABLE creator_profiles
  ADD COLUMN IF NOT EXISTS is_tiktok_shop_moderator boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS tiktok_shop_hourly_rate_eur integer
    CHECK (tiktok_shop_hourly_rate_eur IS NULL OR tiktok_shop_hourly_rate_eur >= 0),
  ADD COLUMN IF NOT EXISTS tiktok_shop_commission_open boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS tiktok_shop_setup text
    CHECK (tiktok_shop_setup IS NULL OR tiktok_shop_setup IN ('remote', 'studio', 'both')),
  ADD COLUMN IF NOT EXISTS tiktok_shop_languages text,
  ADD COLUMN IF NOT EXISTS tiktok_shop_niches text,
  ADD COLUMN IF NOT EXISTS tiktok_shop_showreel_url text;
-- statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_creator_profiles_tiktok_shop_moderator
  ON creator_profiles (is_tiktok_shop_moderator)
  WHERE status = 'active' AND is_tiktok_shop_moderator = true;
-- statement-breakpoint
INSERT INTO schema_migrations (version)
VALUES ('036_tiktok_shop_moderators')
ON CONFLICT (version) DO NOTHING;
