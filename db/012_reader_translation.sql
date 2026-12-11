CREATE TABLE vokai_reader_translation (
  owner_id uuid NOT NULL,
  reading_id uuid NOT NULL,
  chapter integer NOT NULL,
  paragraph integer NOT NULL,
  start_offset integer NOT NULL,
  version integer NOT NULL,
  source_text text NOT NULL,
  result jsonb,
  lease_token uuid,
  lease_until timestamptz,
  PRIMARY KEY (owner_id,reading_id,chapter,paragraph,start_offset,version),
  FOREIGN KEY (owner_id,reading_id) REFERENCES vokai_reading(owner_id,id)
);

ALTER TABLE vokai_agent_execution ADD COLUMN reading_id uuid;
ALTER TABLE vokai_agent_execution DROP CONSTRAINT vokai_agent_execution_scope_check;
ALTER TABLE vokai_agent_execution ADD CONSTRAINT vokai_agent_execution_scope_check
  CHECK (num_nonnulls(analysis_id, job_id, lookup_id, reading_id) = 1);
