CREATE TABLE vokai_reader_metrics (
  owner_id uuid NOT NULL,
  reading_id uuid NOT NULL,
  cache_hits integer NOT NULL DEFAULT 0,
  joined_lookups integer NOT NULL DEFAULT 0,
  PRIMARY KEY (owner_id,reading_id),
  FOREIGN KEY (owner_id,reading_id) REFERENCES vokai_reading(owner_id,id)
);
