-- Migration 038: Brand Wallet Refund Requests (Storno/Erstattung) & Admin Manual SEPA Creator Payouts
-- Ermöglicht Marken die Rückerstattung ungenutzten Wallet-Guthabens (Stripe Refund oder SEPA inkl. Stornorechnung ST-...)
-- sowie dem Team-Admin einen auditierbaren manuellen SEPA-Auszahlungsweg inkl. § 14 Abs. 2 UStG Gutschrift.

CREATE TABLE IF NOT EXISTS brand_refund_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id uuid NOT NULL REFERENCES brand_accounts(id) ON DELETE CASCADE,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  vat_rate_type text NOT NULL DEFAULT 'de_19',
  vat_cents bigint NOT NULL DEFAULT 0,
  gross_refund_cents bigint NOT NULL DEFAULT 0,
  refund_method text NOT NULL DEFAULT 'stripe_or_sepa',
  iban text NOT NULL DEFAULT '',
  account_holder text NOT NULL DEFAULT '',
  reason text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'requested',
  provider_refund_ref text NOT NULL DEFAULT '',
  storno_invoice_number text NOT NULL DEFAULT '',
  source_topup_id uuid REFERENCES wallet_topups(id) ON DELETE SET NULL,
  admin_note text NOT NULL DEFAULT '',
  processed_by_email text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);
-- statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_brand_refund_requests_brand_created
  ON brand_refund_requests (brand_id, created_at DESC);
-- statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_brand_refund_requests_status
  ON brand_refund_requests (status, created_at DESC);
-- statement-breakpoint
ALTER TABLE creator_payouts
  ADD COLUMN IF NOT EXISTS payout_channel text NOT NULL DEFAULT 'stripe_connect',
  ADD COLUMN IF NOT EXISTS manual_reference text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS processed_by_email text NOT NULL DEFAULT '';
-- statement-breakpoint
INSERT INTO schema_migrations (version) VALUES ('038_refunds_and_manual_payouts')
ON CONFLICT DO NOTHING;
