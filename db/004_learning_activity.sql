ALTER TABLE vokai_review_event
  ADD COLUMN IF NOT EXISTS active_ms integer CHECK (active_ms BETWEEN 0 AND 300000);

ALTER TABLE vokai_deck
  ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS target_deck_id uuid;

CREATE INDEX IF NOT EXISTS vokai_review_event_activity
  ON vokai_review_event (owner_id, created_at);
CREATE INDEX IF NOT EXISTS vokai_review_event_first_card
  ON vokai_review_event (owner_id, card_id, created_at, id);
