CREATE TABLE vokai_owner (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  owner_id uuid UNIQUE NOT NULL,
  email text NOT NULL,
  salt text NOT NULL,
  verifier text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  window_start timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE vokai_session (
  digest text PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES vokai_owner(owner_id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
