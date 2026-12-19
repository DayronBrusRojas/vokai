CREATE TABLE vokai_preference (
  owner_id uuid NOT NULL,
  scope text NOT NULL,
  settings jsonb NOT NULL CHECK (jsonb_typeof(settings) = 'object'),
  revision integer NOT NULL DEFAULT 1,
  PRIMARY KEY (owner_id, scope)
);

-- Existing and already queued word clips were synthesized with Heart at 1x.
ALTER TABLE vokai_reader_lookup
  ADD COLUMN audio_voice text NOT NULL DEFAULT 'af_heart'
    CHECK (audio_voice IN ('af_heart','am_michael','bf_emma','bm_george')),
  ADD COLUMN audio_variants jsonb NOT NULL DEFAULT '{}';
