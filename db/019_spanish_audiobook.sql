CREATE TABLE IF NOT EXISTS vokai_chapter_spanish_cache (
  owner_id uuid NOT NULL,
  reading_id uuid NOT NULL,
  chapter integer NOT NULL,
  paragraph integer NOT NULL,
  source_hash text NOT NULL,
  spanish_text text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, reading_id, chapter, paragraph),
  FOREIGN KEY (owner_id, reading_id) REFERENCES vokai_reading(owner_id, id) ON DELETE CASCADE
);
