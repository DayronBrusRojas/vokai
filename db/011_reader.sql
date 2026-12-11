ALTER TABLE vokai_document_analysis ADD COLUMN purpose text NOT NULL DEFAULT 'deck' CHECK (purpose IN ('deck','reader'));

CREATE TABLE vokai_reading (
  owner_id uuid NOT NULL,
  id uuid NOT NULL,
  title text NOT NULL,
  author text,
  source_url text,
  source_format text NOT NULL,
  analysis_id uuid,
  chapters jsonb NOT NULL DEFAULT '[]',
  metadata jsonb NOT NULL DEFAULT '{}',
  position_chapter integer NOT NULL DEFAULT 0,
  position_paragraph integer NOT NULL DEFAULT 0,
  position_offset integer NOT NULL DEFAULT 0,
  position_percent real NOT NULL DEFAULT 0,
  active_ms bigint NOT NULL DEFAULT 0,
  position_version bigint NOT NULL DEFAULT 0,
  deck_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_read_at timestamptz,
  PRIMARY KEY (owner_id,id),
  UNIQUE (owner_id,analysis_id)
);

CREATE TABLE vokai_reader_lookup (
  owner_id uuid NOT NULL,
  reading_id uuid NOT NULL,
  id uuid NOT NULL,
  chapter integer NOT NULL,
  paragraph integer NOT NULL,
  start_offset integer NOT NULL,
  end_offset integer NOT NULL,
  form text NOT NULL,
  quote text NOT NULL,
  quote_offset integer NOT NULL,
  resolution jsonb,
  lease_until timestamptz,
  lease_token uuid,
  audio_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id,id),
  UNIQUE (owner_id,reading_id,chapter,paragraph,start_offset,end_offset),
  FOREIGN KEY (owner_id,reading_id) REFERENCES vokai_reading(owner_id,id)
);

CREATE TABLE vokai_personal_vocabulary (
  owner_id uuid NOT NULL,
  sense_key text NOT NULL,
  lemma text NOT NULL,
  status text NOT NULL CHECK (status IN ('known','saved')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id,sense_key)
);
CREATE INDEX vokai_vocabulary_owner_lemma ON vokai_personal_vocabulary(owner_id,lemma);

CREATE TABLE vokai_reading_selection (
  owner_id uuid NOT NULL,
  reading_id uuid NOT NULL,
  sense_key text NOT NULL,
  lookup_id uuid NOT NULL,
  meaning text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id,reading_id,sense_key),
  FOREIGN KEY (owner_id,reading_id) REFERENCES vokai_reading(owner_id,id),
  FOREIGN KEY (owner_id,lookup_id) REFERENCES vokai_reader_lookup(owner_id,id)
);

ALTER TABLE vokai_agent_execution ADD COLUMN lookup_id uuid;
ALTER TABLE vokai_agent_execution ADD COLUMN operation text;
ALTER TABLE vokai_agent_execution DROP CONSTRAINT vokai_agent_execution_check;
ALTER TABLE vokai_agent_execution ADD CONSTRAINT vokai_agent_execution_scope_check CHECK (num_nonnulls(analysis_id, job_id, lookup_id) = 1);
