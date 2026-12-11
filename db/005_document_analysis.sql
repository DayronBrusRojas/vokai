CREATE TABLE IF NOT EXISTS vokai_document_analysis (
  owner_id uuid NOT NULL,
  id uuid NOT NULL,
  url text NOT NULL,
  level text NOT NULL,
  stage text NOT NULL DEFAULT 'queued',
  result jsonb,
  lease_token uuid,
  lease_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, id)
);
CREATE UNIQUE INDEX IF NOT EXISTS vokai_one_active_analysis
  ON vokai_document_analysis (owner_id) WHERE stage <> 'done';
CREATE INDEX IF NOT EXISTS vokai_document_analysis_queue
  ON vokai_document_analysis (created_at) WHERE stage <> 'done';
