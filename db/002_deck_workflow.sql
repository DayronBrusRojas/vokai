CREATE TABLE IF NOT EXISTS vokai_deck (
  owner_id uuid NOT NULL,
  id uuid NOT NULL,
  input jsonb NOT NULL,
  stage text NOT NULL DEFAULT 'queued',
  progress jsonb NOT NULL DEFAULT '{"done":0,"total":0}',
  cards jsonb NOT NULL DEFAULT '[]',
  source_url text,
  error text,
  lease_token uuid,
  lease_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, id)
);
CREATE INDEX IF NOT EXISTS vokai_deck_queue ON vokai_deck (stage, created_at);
CREATE UNIQUE INDEX IF NOT EXISTS vokai_one_active_per_owner ON vokai_deck (owner_id)
WHERE stage NOT IN ('completed', 'error');

CREATE TABLE IF NOT EXISTS vokai_review_state (
  owner_id uuid NOT NULL,
  deck_id uuid NOT NULL,
  card_id uuid NOT NULL,
  due_at timestamptz NOT NULL,
  interval_days integer NOT NULL,
  PRIMARY KEY (owner_id, deck_id, card_id),
  FOREIGN KEY (owner_id, deck_id) REFERENCES vokai_deck(owner_id, id)
);
CREATE TABLE IF NOT EXISTS vokai_review_event (
  owner_id uuid NOT NULL,
  id uuid NOT NULL,
  deck_id uuid NOT NULL,
  card_id uuid NOT NULL,
  rating text NOT NULL,
  due_at timestamptz NOT NULL,
  interval_days integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, id),
  FOREIGN KEY (owner_id, deck_id) REFERENCES vokai_deck(owner_id, id)
);
