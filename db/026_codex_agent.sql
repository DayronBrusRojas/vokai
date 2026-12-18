ALTER TABLE vokai_agent_pilot DROP CONSTRAINT vokai_agent_pilot_provider_check;
ALTER TABLE vokai_agent_pilot ADD CONSTRAINT vokai_agent_pilot_provider_check
  CHECK (provider IN ('antigravity', 'codex'));
