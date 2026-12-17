-- Migration 031: Per-Creator-Auszahlungsdeckel & hartes Zählende (Stichtag) für Kampagnen
-- Schützt Markenbudgets (z. B. 1.500 € Gesamtbudget, max. 500 € pro Creator, Stichtag 20.01.2027).

ALTER TABLE brand_campaigns
  ADD COLUMN IF NOT EXISTS max_payout_per_creator_cents integer
    CHECK (max_payout_per_creator_cents IS NULL OR max_payout_per_creator_cents > 0),
  ADD COLUMN IF NOT EXISTS counting_ends_at timestamptz;
-- statement-breakpoint

CREATE INDEX IF NOT EXISTS idx_brand_campaigns_counting_ends_at
  ON brand_campaigns (counting_ends_at)
  WHERE counting_ends_at IS NOT NULL;
-- statement-breakpoint

INSERT INTO schema_migrations (version)
VALUES ('031_campaign_payout_caps_and_cutoff')
ON CONFLICT (version) DO NOTHING;
