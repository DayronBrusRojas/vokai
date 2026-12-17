-- Contextual lookups resolved by Vokai's local translator ("IA local") are measured
-- separately from dictionary and agent meanings.
ALTER TABLE vokai_reader_lookup_measurement
  DROP CONSTRAINT IF EXISTS vokai_reader_lookup_measurement_outcome_check;

ALTER TABLE vokai_reader_lookup_measurement
  ADD CONSTRAINT vokai_reader_lookup_measurement_outcome_check
  CHECK (outcome IN ('prepared_meaning','cached_meaning','dictionary_meaning','context_meaning','sentence_only','agent_meaning','unavailable','abandoned'));
