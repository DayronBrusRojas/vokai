import assert from "node:assert/strict";
import test from "node:test";
import { pilotEnabled, pilotRequestAllowed } from "../src/agents/pilot.ts";

test("the pilot accepts same-origin requests only on the configured loopback host", (context) => {
  const previous = { ...process.env };
  context.after(() => {
    for (const key of [
      "VOKAI_AGENT_PILOT_ORIGIN",
      "VOKAI_AGENT_PILOT_URL",
      "VOKAI_AGENT_PILOT_TOKEN",
    ]) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });
  process.env.VOKAI_AGENT_PILOT_URL = "http://antigravity:3812";
  process.env.VOKAI_AGENT_PILOT_TOKEN =
    "private-pilot-test-value-of-good-length";
  process.env.VOKAI_AGENT_PILOT_ORIGIN = "https://vokai.example";
  assert.equal(pilotEnabled(), false);

  process.env.VOKAI_AGENT_PILOT_ORIGIN = "http://localhost:3000";
  assert.equal(pilotEnabled(), true);
  const request = (host: string, site?: string) =>
    new Request("http://localhost:3000/api/agents", {
      headers: { host, ...(site ? { "sec-fetch-site": site } : {}) },
    });
  assert.equal(
    pilotRequestAllowed(request("localhost:3000", "same-origin")),
    true,
  );
  assert.equal(
    pilotRequestAllowed(request("localhost:3000", "same-site")),
    false,
  );
  assert.equal(pilotRequestAllowed(request("localhost:3000")), false);
  assert.equal(
    pilotRequestAllowed(request("vokai.example", "same-origin")),
    false,
  );
});
