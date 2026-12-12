CREATE TABLE vokai_reading_deck_link (
  owner_id uuid NOT NULL,
  reading_id uuid NOT NULL,
  deck_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, reading_id, deck_id),
  FOREIGN KEY (owner_id, reading_id) REFERENCES vokai_reading(owner_id, id) ON DELETE CASCADE,
  FOREIGN KEY (owner_id, deck_id) REFERENCES vokai_deck(owner_id, id) ON DELETE CASCADE
);

INSERT INTO vokai_reading_deck_link(owner_id, reading_id, deck_id)
SELECT r.owner_id, r.id, d.id
FROM vokai_reading r
JOIN vokai_deck d ON d.owner_id = r.owner_id AND d.id = r.deck_id
WHERE d.target_deck_id IS NULL
ON CONFLICT DO NOTHING;

INSERT INTO vokai_reading_deck_link(owner_id, reading_id, deck_id)
SELECT r.owner_id, r.id, destination.id
FROM vokai_reading r
JOIN vokai_deck job ON job.owner_id = r.owner_id AND job.generation_plan->'reading'->>'id' = r.id::text
JOIN vokai_deck destination ON destination.owner_id = r.owner_id AND destination.id = coalesce(job.target_deck_id, job.id)
WHERE destination.target_deck_id IS NULL
ON CONFLICT DO NOTHING;

CREATE INDEX vokai_reader_lookup_resolved_lemma
ON vokai_reader_lookup(owner_id, lower(resolution->>'lemma'), (resolution->>'partOfSpeech'))
WHERE resolution IS NOT NULL;
