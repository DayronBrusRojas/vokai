CREATE TABLE IF NOT EXISTS contextual_card (
  owner_id text NOT NULL,
  id text NOT NULL,
  sense_id text NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
  PRIMARY KEY (owner_id, id)
);
