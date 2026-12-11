CREATE TABLE vokai_agent_execution (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL,
  provider text NOT NULL,
  account_id text NOT NULL,
  analysis_id uuid,
  job_id uuid,
  stage text NOT NULL,
  retry boolean NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  duration_ms integer,
  outcome text NOT NULL DEFAULT 'running',
  model text,
  input_tokens bigint,
  output_tokens bigint,
  reasoning_tokens bigint,
  cached_input_tokens bigint,
  total_tokens bigint,
  token_source text NOT NULL DEFAULT 'unavailable'
    CHECK (token_source IN ('provider', 'estimated', 'unavailable')),
  CHECK (num_nonnulls(analysis_id, job_id) = 1)
);
CREATE INDEX vokai_agent_execution_owner_time ON vokai_agent_execution(owner_id, started_at);
CREATE INDEX vokai_agent_execution_analysis ON vokai_agent_execution(owner_id, analysis_id) WHERE analysis_id IS NOT NULL;
CREATE INDEX vokai_agent_execution_job ON vokai_agent_execution(owner_id, job_id) WHERE job_id IS NOT NULL;
