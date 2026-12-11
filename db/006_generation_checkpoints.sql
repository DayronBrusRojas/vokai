ALTER TABLE vokai_deck ADD COLUMN IF NOT EXISTS generation_plan jsonb;

DROP INDEX IF EXISTS vokai_one_active_per_owner;
CREATE UNIQUE INDEX vokai_one_active_per_owner ON vokai_deck (owner_id)
  WHERE stage NOT IN ('completed', 'error', 'paused');
