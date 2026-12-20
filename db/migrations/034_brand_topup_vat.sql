-- Migration 034: Self-Service USt.-Weiche für Marken-Aufladungen (DE 19 %, EU B2B Reverse Charge 0 %, Drittland 0 %)
-- Speichert Rechnungsprofil der Marke am Wallet und unveränderlichen Steuer-Snapshot pro Top-up/Rechnung.

ALTER TABLE brand_wallets
  ADD COLUMN IF NOT EXISTS billing_company text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS billing_country text NOT NULL DEFAULT 'DE',
  ADD COLUMN IF NOT EXISTS billing_vat_id text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS billing_street text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS billing_postal_code text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS billing_city text NOT NULL DEFAULT '';
-- statement-breakpoint

ALTER TABLE wallet_topups
  ADD COLUMN IF NOT EXISTS vat_rate_type text NOT NULL DEFAULT 'legacy_0'
    CHECK (vat_rate_type IN ('de_19', 'eu_reverse_charge', 'non_eu_export', 'legacy_0')),
  ADD COLUMN IF NOT EXISTS vat_rate_bps integer NOT NULL DEFAULT 0 CHECK (vat_rate_bps >= 0 AND vat_rate_bps <= 5000),
  ADD COLUMN IF NOT EXISTS vat_cents bigint NOT NULL DEFAULT 0 CHECK (vat_cents >= 0),
  ADD COLUMN IF NOT EXISTS billing_country text NOT NULL DEFAULT 'DE',
  ADD COLUMN IF NOT EXISTS billing_vat_id text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS billing_company text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS billing_address text NOT NULL DEFAULT '';
-- statement-breakpoint

INSERT INTO schema_migrations (version)
VALUES ('034_brand_topup_vat')
ON CONFLICT (version) DO NOTHING;
