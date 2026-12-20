-- Migration 033: DACH-Steuerprofil-Erweiterung (AT EU-Kleinunternehmerregelung mit -EX-ID)
-- und Ausweis der 19 % USt. auf Netto-Creator-Auszahlungen (DE Regelbesteuerung).

ALTER TABLE creator_tax_profiles
  ADD COLUMN IF NOT EXISTS eu_sme_exemption boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS eu_sme_id text NOT NULL DEFAULT '';
-- statement-breakpoint

ALTER TABLE creator_payouts
  ADD COLUMN IF NOT EXISTS vat_cents bigint NOT NULL DEFAULT 0 CHECK (vat_cents >= 0);
-- statement-breakpoint

INSERT INTO schema_migrations (version)
VALUES ('033_creator_tax_dach_eu_sme')
ON CONFLICT (version) DO NOTHING;
