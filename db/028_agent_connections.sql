-- Each connection gets a stable identity bound to one operator-provisioned
-- profile. The provider no longer acts as the key, so another isolated profile
-- can be added without sharing a session. Existing rows keep their sessions:
-- the built-in profile reference equals the provider name.
ALTER TABLE vokai_agent_pilot ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE vokai_agent_pilot ADD COLUMN profile_ref text;
UPDATE vokai_agent_pilot SET profile_ref = provider;
ALTER TABLE vokai_agent_pilot ALTER COLUMN profile_ref SET NOT NULL;
ALTER TABLE vokai_agent_pilot ADD CONSTRAINT vokai_agent_pilot_profile_ref_check
  CHECK (profile_ref ~ '^[a-z][a-z0-9-]{1,30}$');
ALTER TABLE vokai_agent_pilot DROP CONSTRAINT vokai_agent_pilot_pkey;
ALTER TABLE vokai_agent_pilot ADD PRIMARY KEY (id);
-- A profile is one credential volume: it can belong to a single owner.
ALTER TABLE vokai_agent_pilot ADD CONSTRAINT vokai_agent_pilot_profile_unique UNIQUE (profile_ref);
ALTER TABLE vokai_agent_pilot ADD CONSTRAINT vokai_agent_pilot_owner_id_unique UNIQUE (id, owner_id);
ALTER TABLE vokai_agent_pilot DROP CONSTRAINT vokai_agent_pilot_provider_check;
ALTER TABLE vokai_agent_pilot ADD CONSTRAINT vokai_agent_pilot_provider_check
  CHECK (provider IN ('antigravity', 'codex', 'claude'));

-- Enabled is a Vokai routing switch. It never revokes the provider session.
ALTER TABLE vokai_agent_pilot ADD COLUMN enabled boolean NOT NULL DEFAULT true;
ALTER TABLE vokai_agent_pilot ADD COLUMN priority smallint NOT NULL DEFAULT 100
  CHECK (priority BETWEEN 0 AND 1000);
-- NULL keeps the harness default. Only documented aliases are offered.
ALTER TABLE vokai_agent_pilot ADD COLUMN model text
  CHECK (model IS NULL OR model ~ '^[a-z0-9][a-z0-9.:-]{0,63}$');
ALTER TABLE vokai_agent_pilot ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
-- Preserve the previous fallback order: Antigravity, then the others.
UPDATE vokai_agent_pilot SET priority = CASE provider WHEN 'antigravity' THEN 10 ELSE 20 END;

-- Several primaries were possible. Keep the one the previous selector
-- preferred and clear the rest before enforcing a single primary per owner.
UPDATE vokai_agent_pilot SET primary_agent = false WHERE id IN (
  SELECT id FROM (
    SELECT id, row_number() OVER (
      PARTITION BY owner_id
      ORDER BY (provider <> 'antigravity'), provider, id
    ) AS position
    FROM vokai_agent_pilot WHERE primary_agent
  ) ranked WHERE position > 1
);
CREATE UNIQUE INDEX vokai_agent_pilot_one_primary
  ON vokai_agent_pilot(owner_id) WHERE primary_agent;

-- Optional connection per task family, always owned by the same owner.
CREATE TABLE vokai_agent_task_route (
  owner_id uuid NOT NULL,
  task text NOT NULL CHECK (task IN ('generation', 'reader', 'translation')),
  connection_id uuid NOT NULL,
  reasoning_mode text CHECK (reasoning_mode IN ('fast', 'balanced', 'advanced')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, task),
  FOREIGN KEY (connection_id, owner_id)
    REFERENCES vokai_agent_pilot(id, owner_id) ON DELETE CASCADE
);

-- Snapshot taken when a deck job is queued. Resume uses it instead of
-- choosing again, so a job never changes account, model or mode silently.
ALTER TABLE vokai_deck ADD COLUMN agent_connection_id uuid;
ALTER TABLE vokai_deck ADD COLUMN agent_reasoning_mode text
  CHECK (agent_reasoning_mode IN ('fast', 'balanced', 'advanced'));
ALTER TABLE vokai_deck ADD COLUMN agent_model text;
ALTER TABLE vokai_deck ADD COLUMN agent_route_reason text;

-- Execution history: what was requested, why that connection, which harness.
ALTER TABLE vokai_agent_execution ADD COLUMN requested_mode text;
ALTER TABLE vokai_agent_execution ADD COLUMN requested_model text;
ALTER TABLE vokai_agent_execution ADD COLUMN route_reason text;
ALTER TABLE vokai_agent_execution ADD COLUMN reported_effort text;
ALTER TABLE vokai_agent_execution ADD COLUMN harness_version text;
