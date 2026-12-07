-- Migration 030: KI-Transparenz-Bestätigung bei Kampagnen-Einreichungen (EU AI Act Art. 50)
ALTER TABLE brand_campaign_submissions
  ADD COLUMN IF NOT EXISTS ai_disclosure_status text NOT NULL DEFAULT 'unspecified'
    CHECK (ai_disclosure_status IN ('unspecified', 'human_only', 'ai_assisted')),
  ADD COLUMN IF NOT EXISTS ai_disclosure_note text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS ai_confirmed_at timestamptz;
-- statement-breakpoint
INSERT INTO schema_migrations (version)
VALUES ('030_submission_ai_disclosure')
ON CONFLICT DO NOTHING;
