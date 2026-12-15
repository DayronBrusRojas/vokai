CREATE TABLE IF NOT EXISTS vokai_dictionary_entry (
  headword text PRIMARY KEY,
  senses jsonb NOT NULL
);

CREATE INDEX IF NOT EXISTS vokai_dictionary_headword_prefix
  ON vokai_dictionary_entry (headword text_pattern_ops);

ALTER TABLE vokai_reader_lookup_measurement
  DROP CONSTRAINT IF EXISTS vokai_reader_lookup_measurement_outcome_check;

ALTER TABLE vokai_reader_lookup_measurement
  ADD CONSTRAINT vokai_reader_lookup_measurement_outcome_check
  CHECK (outcome IN ('prepared_meaning','cached_meaning','dictionary_meaning','sentence_only','agent_meaning','unavailable','abandoned'));
