ALTER TABLE vokai_agent_pilot ADD COLUMN reasoning_mode text NOT NULL DEFAULT 'fast'
  CHECK (reasoning_mode IN ('fast', 'balanced', 'advanced'));
