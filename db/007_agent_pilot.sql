CREATE TABLE vokai_agent_pilot (
  provider text PRIMARY KEY CHECK (provider = 'antigravity'),
  owner_id uuid NOT NULL,
  name text NOT NULL DEFAULT 'Antigravity' CHECK (length(name) BETWEEN 1 AND 60),
  attached boolean NOT NULL DEFAULT false,
  verified boolean NOT NULL DEFAULT false,
  last_checked timestamptz,
  primary_agent boolean NOT NULL DEFAULT false,
  allow_local_alternative boolean NOT NULL DEFAULT false,
  CHECK (NOT primary_agent OR attached)
);
