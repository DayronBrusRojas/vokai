ALTER TABLE vokai_reading ADD COLUMN import_started_at timestamptz;
ALTER TABLE vokai_reading ADD COLUMN import_ready_at timestamptz;

CREATE TABLE vokai_reader_lookup_measurement (
  owner_id uuid NOT NULL,
  reading_id uuid NOT NULL,
  id uuid NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('prepared_meaning','cached_meaning','sentence_only','agent_meaning','unavailable','abandoned')),
  agent_requested boolean NOT NULL,
  duration_ms integer NOT NULL CHECK (duration_ms BETWEEN 0 AND 600000),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (owner_id,reading_id,id),
  FOREIGN KEY (owner_id,reading_id) REFERENCES vokai_reading(owner_id,id)
);

CREATE TABLE vokai_reader_deck_measurement (
  owner_id uuid NOT NULL,
  deck_id uuid NOT NULL,
  reading_id uuid NOT NULL,
  first_card_at timestamptz,
  linguistic_at timestamptz,
  completed_at timestamptz,
  PRIMARY KEY (owner_id,deck_id)
);

CREATE FUNCTION vokai_measure_reader_deck() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE stamp timestamptz := clock_timestamp();
BEGIN
  IF EXISTS (
    SELECT 1 FROM vokai_reader_deck_measurement
    WHERE owner_id=NEW.owner_id AND deck_id=NEW.id AND completed_at IS NULL
  ) THEN
    UPDATE vokai_reader_deck_measurement SET
      first_card_at=coalesce(first_card_at, CASE WHEN jsonb_array_length(NEW.cards)>0 THEN stamp END),
      linguistic_at=coalesce(linguistic_at, CASE WHEN NEW.progress->'metrics' ? 'linguisticCompletedMs' THEN stamp END),
      completed_at=CASE WHEN NEW.stage='completed' THEN stamp END
    WHERE owner_id=NEW.owner_id AND deck_id=NEW.id AND completed_at IS NULL
      AND ((first_card_at IS NULL AND jsonb_array_length(NEW.cards)>0)
        OR (linguistic_at IS NULL AND NEW.progress->'metrics' ? 'linguisticCompletedMs')
        OR NEW.stage='completed');
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER vokai_reader_deck_milestones AFTER UPDATE OF cards, progress, stage ON vokai_deck
FOR EACH ROW WHEN (NEW.generation_plan->'reading' IS NOT NULL)
EXECUTE FUNCTION vokai_measure_reader_deck();
