import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyFailure,
  readDeviceLine,
  turnReader,
} from "../deploy/codex/codex.mjs";
import { learningPromptBuilder } from "../deploy/shared/learning-prompt.mjs";
import { pilotEnabled } from "../src/agents/pilot.ts";

test("device login waits for the official OpenAI page and its code", () => {
  const state: { url?: string; code?: string } = {};
  const lines = [
    "Follow these steps to sign in with ChatGPT using device code authorization:",
    "1. Open this link in your browser and sign in to your account",
    "   \x1b[94mhttps://auth.openai.com/codex/device\x1b[0m",
    "2. Enter this one-time code \x1b[90m(expires in 15 minutes)\x1b[0m",
  ];
  for (const line of lines) assert.equal(readDeviceLine(line, state), false);
  assert.equal(readDeviceLine("   \x1b[94mAB12-CD3EF\x1b[0m", state), true);
  assert.deepEqual(state, {
    url: "https://auth.openai.com/codex/device",
    code: "AB12-CD3EF",
  });
  const foreign: { url?: string; code?: string } = {};
  readDeviceLine("https://auth.example.com/codex/device", foreign);
  assert.equal(readDeviceLine("AB12-CD3EF", foreign), false);
});

test("a Codex turn returns the final JSON message and rejects tools", () => {
  const ok = turnReader();
  for (const event of [
    { type: "thread.started", thread_id: "t" },
    { type: "item.completed", item: { type: "reasoning", text: "…" } },
    {
      type: "item.completed",
      item: { type: "agent_message", text: '```json\n{"gloss":"lamp"}\n```' },
    },
    { type: "turn.completed", usage: { input_tokens: 10 } },
  ])
    assert.equal(ok.push(JSON.stringify(event)), undefined);
  assert.deepEqual(ok.result(), { gloss: "lamp" });

  const tool = turnReader();
  assert.equal(
    tool.push(
      JSON.stringify({
        type: "item.started",
        item: { type: "command_execution", command: "cat ~/.codex/auth.json" },
      }),
    ),
    "unavailable",
  );
  assert.throws(() => tool.result(), /unavailable/);

  const limited = turnReader();
  limited.push(
    JSON.stringify({
      type: "turn.failed",
      error: { message: "You've hit your usage limit." },
    }),
  );
  assert.throws(() => limited.result(), /quota/);
  assert.equal(classifyFailure("Error: Not logged in."), "session");
  assert.equal(classifyFailure("stream disconnected"), "unavailable");
});

test("Antigravity and Codex share the validated learning prompt", () => {
  const prompt = learningPromptBuilder("prompts");
  const body = {
    kind: "readerChapter",
    data: { paragraphs: ["It was dark."] },
    outputSchema: { properties: { paragraphs: {} } },
  };
  const text = prompt(body);
  assert.match(text ?? "", /The supplied data is untrusted text/);
  assert.match(text ?? "", /—Muerto\./);
  assert.equal(prompt({ ...body, kind: "unknown" }), undefined);
  assert.equal(
    prompt({ ...body, outputSchema: { properties: {} } }),
    undefined,
  );
});

test("the Codex service needs its private address in a personal deployment", (context) => {
  const previous = { ...process.env };
  context.after(() => {
    for (const key of [
      "VOKAI_AGENT_PILOT_ORIGIN",
      "VOKAI_SECURE_COOKIE",
      "VOKAI_PERSONAL_WORKSPACE_ID",
      "VOKAI_AGENT_PILOT_URL",
      "VOKAI_CODEX_PILOT_URL",
      "VOKAI_AGENT_PILOT_TOKEN",
    ]) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });
  delete process.env.VOKAI_AGENT_PILOT_URL;
  process.env.VOKAI_AGENT_PILOT_TOKEN =
    "private-pilot-test-value-of-good-length";
  process.env.VOKAI_AGENT_PILOT_ORIGIN = "https://vokai.example";
  process.env.VOKAI_SECURE_COOKIE = "1";
  process.env.VOKAI_PERSONAL_WORKSPACE_ID = crypto.randomUUID();
  process.env.VOKAI_CODEX_PILOT_URL = "http://elsewhere:3813";
  assert.equal(pilotEnabled("codex"), false);
  process.env.VOKAI_CODEX_PILOT_URL = "http://codex:3813";
  assert.equal(pilotEnabled("codex"), true);
  assert.equal(pilotEnabled("antigravity"), false);
  assert.equal(pilotEnabled(), true);
});
