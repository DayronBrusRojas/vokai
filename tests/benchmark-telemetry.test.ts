import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";
import { readAcpUsage } from "../deploy/antigravity/acp.mjs";
import { readUsage } from "../deploy/codex/codex.mjs";
import { readResult } from "../deploy/claude/claude.mjs";
import {
  capturePilotLearnCall,
  createRequestBudget,
} from "../evals/runners/live-pilot.ts";
import { assembleAuthoritativePrompt } from "../prompts/registry.mjs";
import { combinedOutputSchema } from "../src/workflow/generation/model-requests.ts";

test("provider token parsers retain documented cache and reasoning counters conservatively", () => {
  assert.deepEqual(
    readUsage({
      input_tokens: 120,
      cached_input_tokens: 90,
      cache_write_input_tokens: 8,
      output_tokens: 24,
      reasoning_output_tokens: 11,
    }),
    {
      inputTokens: 120,
      outputTokens: 24,
      cachedInputTokens: 90,
      cacheWriteInputTokens: 8,
      reasoningOutputTokens: 11,
      totalTokens: 144,
    },
  );
  assert.deepEqual(readUsage({ input_tokens: -1, output_tokens: "24" }), {
    inputTokens: undefined,
    outputTokens: undefined,
    cachedInputTokens: undefined,
    cacheWriteInputTokens: undefined,
    reasoningOutputTokens: undefined,
    totalTokens: undefined,
  });

  const claude = readResult(
    JSON.stringify({
      type: "result",
      subtype: "success",
      result: "{}",
      usage: {
        input_tokens: 12,
        cache_creation_input_tokens: 30,
        cache_read_input_tokens: 50,
        output_tokens: 9,
      },
    }),
  );
  assert.deepEqual(claude.usage, {
    inputTokens: 92,
    outputTokens: 9,
    cachedInputTokens: 50,
    cacheWriteInputTokens: 30,
    totalTokens: 101,
  });
});

test("ACP usage parser accepts context and cost only when wire values are valid", () => {
  assert.deepEqual(
    readAcpUsage({
      sessionUpdate: "usage_update",
      used: 120,
      size: 200_000,
      cost: { amount: 0.02, currency: "USD" },
    }),
    {
      contextTokens: 120,
      contextWindowTokens: 200_000,
      cost: { amount: 0.02, currency: "USD" },
    },
  );
  assert.equal(
    readAcpUsage({ sessionUpdate: "usage_update", used: "120", size: 200 }),
    undefined,
  );
});

test("benchmark capture preserves optional token details and Antigravity quota snapshots", async (t) => {
  const assembled = assembleAuthoritativePrompt({
    taskId: "combined",
    outputSchema: combinedOutputSchema as {
      properties?: Record<string, unknown>;
    },
    serializedInput: "",
  });
  assert.equal(assembled.ok, true);
  if (!assembled.ok) return;
  const server = createServer(async (req, res) => {
    if (req.url === "/quota") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          checkedAt: "2026-12-20T12:00:00.000Z",
          groups: [
            {
              name: "Gemini",
              buckets: [
                {
                  window: "weekly",
                  remaining: 0.75,
                  resetsAt: "2026-12-21T00:00:00.000Z",
                },
                { window: "bad", remaining: 3, resetsAt: null },
              ],
            },
          ],
        }),
      );
      return;
    }
    let body = "";
    for await (const chunk of req) body += chunk;
    const request = JSON.parse(body);
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        data: { entries: [] },
        usage: {
          inputTokens: 120,
          outputTokens: 24,
          totalTokens: 144,
          cachedInputTokens: 90,
          cacheWriteInputTokens: 8,
          reasoningOutputTokens: 11,
        },
        acpUsage: {
          contextTokens: 100,
          contextWindowTokens: 200_000,
          cost: { amount: 0.02, currency: "USD" },
        },
        prompt: {
          taskId: "combined",
          version: request.promptVersion,
          templateHash: request.templateHash,
          assembledHash: assembled.trace.assembledHash,
        },
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const address = server.address() as AddressInfo;
  const record = await capturePilotLearnCall({
    config: {
      pilotUrl: `http://127.0.0.1:${address.port}`,
      pilotToken: "benchmark-telemetry-test-token",
    },
    budget: createRequestBudget(1),
    provider: "antigravity",
    label: "telemetry",
    taskId: "combined",
    data: { candidates: [] },
    outputSchema: combinedOutputSchema,
  });
  assert.equal(record.ok, true);
  assert.equal(record.cachedInputTokens, 90);
  assert.equal(record.cacheWriteInputTokens, 8);
  assert.equal(record.reasoningOutputTokens, 11);
  assert.deepEqual(record.acpUsage, {
    contextTokens: 100,
    contextWindowTokens: 200_000,
    cost: { amount: 0.02, currency: "USD" },
  });
  assert.deepEqual(record.quotaSnapshot?.groups[0].buckets, [
    {
      window: "weekly",
      remaining: 0.75,
      resetsAt: "2026-12-21T00:00:00.000Z",
    },
    { window: "bad", remaining: null, resetsAt: null },
  ]);
});
