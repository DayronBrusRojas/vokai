CREATE TABLE vokai_reading_annotation (
  owner_id uuid NOT NULL,
  reading_id uuid NOT NULL,
  id uuid NOT NULL,
  chapter integer NOT NULL CHECK (chapter >= 0 AND chapter < 500),
  start_paragraph integer NOT NULL CHECK (start_paragraph >= 0),
  start_offset integer NOT NULL CHECK (start_offset >= 0),
  end_paragraph integer NOT NULL CHECK (end_paragraph >= start_paragraph),
  end_offset integer NOT NULL CHECK (end_offset >= 0),
  kind text NOT NULL CHECK (kind IN ('highlight','underline','strike','note')),
  color text NOT NULL CHECK (color IN ('gold','rose','sage','blue')),
  note text NOT NULL DEFAULT '' CHECK (char_length(note) <= 2000),
  drawing jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(drawing)='array'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner_id, reading_id, id),
  FOREIGN KEY (owner_id, reading_id) REFERENCES vokai_reading(owner_id, id) ON DELETE CASCADE
);

CREATE INDEX vokai_reading_annotation_chapter
  ON vokai_reading_annotation(owner_id, reading_id, chapter, start_paragraph, start_offset);
