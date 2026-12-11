ALTER TABLE vokai_reading_selection ADD COLUMN prepared_entry jsonb;
ALTER TABLE vokai_reading_selection ADD COLUMN prep_token uuid;
ALTER TABLE vokai_reading_selection ADD COLUMN prep_after timestamptz;

ALTER TABLE vokai_reader_lookup ADD COLUMN audio_requested_at timestamptz;
ALTER TABLE vokai_reader_lookup ADD COLUMN audio_priority boolean NOT NULL DEFAULT false;
ALTER TABLE vokai_reader_lookup ADD COLUMN audio_token uuid;
ALTER TABLE vokai_reader_lookup ADD COLUMN audio_after timestamptz;
ALTER TABLE vokai_reader_lookup ADD COLUMN audio_failed boolean NOT NULL DEFAULT false;

CREATE INDEX vokai_reader_audio_queue ON vokai_reader_lookup
 (audio_priority DESC,audio_requested_at) WHERE audio_requested_at IS NOT NULL AND audio_key IS NULL;
