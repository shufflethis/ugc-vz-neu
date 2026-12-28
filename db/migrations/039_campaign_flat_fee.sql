-- Migration 039: Einheitliche 149 EUR Kampagnen-Netzwerk-Fee (Flat bis 1.000 EUR, darueber 15 %)
-- Speichert die bei Aktivierung sofort verdiente (nicht erstattbare) Flat-Fee je Kampagnen-Reservierung.
-- Bestehende Alt-Reservierungen behalten DEFAULT 0, damit historische Abrechnungen unveraendert bleiben.

ALTER TABLE campaign_reservations
  ADD COLUMN IF NOT EXISTS flat_fee_cents bigint NOT NULL DEFAULT 0;
-- statement-breakpoint
INSERT INTO schema_migrations (version) VALUES ('039_campaign_flat_fee')
ON CONFLICT DO NOTHING;
