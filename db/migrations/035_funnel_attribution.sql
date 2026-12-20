-- 035_funnel_attribution.sql
-- Durchgaengige, PII-freie Funnel-Attribution von Suche ueber Profilaufruf, Auswahl,
-- Entwurf, bestaetigtes Marken-Konto und Budget-Reservierung bis erste Zahlung & 30-Tage-Wiederbuchung.

ALTER TABLE search_log
  ADD COLUMN IF NOT EXISTS funnel_id text,
  ADD COLUMN IF NOT EXISTS selected_creator_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS campaign_public_id text;
-- statement-breakpoint
CREATE INDEX IF NOT EXISTS search_log_funnel_idx
  ON search_log (funnel_id)
  WHERE funnel_id IS NOT NULL;
-- statement-breakpoint
ALTER TABLE brand_campaigns
  ADD COLUMN IF NOT EXISTS source_search_log_id bigint,
  ADD COLUMN IF NOT EXISTS funnel_id text;
-- statement-breakpoint
CREATE INDEX IF NOT EXISTS brand_campaigns_funnel_idx
  ON brand_campaigns (funnel_id)
  WHERE funnel_id IS NOT NULL;
-- statement-breakpoint
CREATE TABLE IF NOT EXISTS brand_funnel_events (
  id bigserial PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  funnel_id text NOT NULL,
  search_log_id bigint,
  brand_id uuid,
  campaign_id uuid,
  campaign_public_id text,
  stage text NOT NULL CHECK (
    stage IN (
      'search',
      'profile_view',
      'creator_select',
      'campaign_draft',
      'account_verified',
      'budget_reserved',
      'first_payment',
      'repeat_booking_30d'
    )
  ),
  amount_cents bigint CHECK (amount_cents IS NULL OR amount_cents >= 0),
  meta jsonb NOT NULL DEFAULT '{}'::jsonb
);
-- statement-breakpoint
CREATE INDEX IF NOT EXISTS brand_funnel_events_funnel_idx
  ON brand_funnel_events (funnel_id, created_at ASC);
-- statement-breakpoint
CREATE INDEX IF NOT EXISTS brand_funnel_events_brand_stage_idx
  ON brand_funnel_events (brand_id, stage, created_at DESC)
  WHERE brand_id IS NOT NULL;
-- statement-breakpoint
ALTER TABLE brand_funnel_events ENABLE ROW LEVEL SECURITY;
-- statement-breakpoint
INSERT INTO schema_migrations (version)
VALUES ('035_funnel_attribution')
ON CONFLICT (version) DO NOTHING;
