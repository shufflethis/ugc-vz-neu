-- Migration 037: Optionale Brand-Logo-URL auf Marken-Konten und Kampagnen.

ALTER TABLE brand_accounts
  ADD COLUMN IF NOT EXISTS logo_url text NOT NULL DEFAULT '';
-- statement-breakpoint
ALTER TABLE brand_campaigns
  ADD COLUMN IF NOT EXISTS brand_logo_url text NOT NULL DEFAULT '';
-- statement-breakpoint
INSERT INTO schema_migrations (version) VALUES ('037_brand_logo_url')
ON CONFLICT DO NOTHING;
