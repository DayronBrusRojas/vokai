CREATE TABLE IF NOT EXISTS vokai_approved_visual (
  owner_id uuid NOT NULL,
  sense_id text NOT NULL,
  asset jsonb NOT NULL CHECK (jsonb_typeof(asset) = 'object'),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, sense_id)
);
