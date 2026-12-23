import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  PILOT_B_PASSAGES,
  vocabularyV3OutputSchema,
} from "../evals/experiments/vocabulary-v3-contract.ts";
import {
  BudgetExhaustedError,
  capturePilotLearnCall,
  checkPilotAvailability,
  createRequestBudget,
} from "../evals/runners/live-pilot.ts";
import {
  assembleAuthoritativePrompt,
  resolvePromptSpec,
} from "../prompts/registry.mjs";
import { resolveCandidateOccurrence } from "../src/domain/study-evidence.ts";
import { combinedOutputSchema } from "../src/workflow/generation/model-requests.ts";

test("createRequestBudget enforces hard cap across retries and rejects invalid caps", () => {
  assert.equal(createRequestBudget(148).snapshot().limit, 148);
  assert.throws(() => createRequestBudget(149));
  assert.throws(() => createRequestBudget(-1));

  const budget = createRequestBudget(2);
  assert.equal(budget.claim("call-1").attemptNumber, 1);
  assert.equal(budget.claim("call-2").attemptNumber, 2);
  assert.deepEqual(budget.snapshot(), {
    limit: 2,
    consumed: 2,
    remaining: 0,
    mode: "memory",
  });
  assert.throws(
    () => budget.claim("call-3"),
    (error: unknown) =>
      error instanceof BudgetExhaustedError &&
      error.consumed === 2 &&
      error.limit === 2,
  );
  assert.equal(budget.snapshot().consumed, 2);
});

test("capturePilotLearnCall captures trace, rejects mismatch, counts failures, and checks availability offline", async (t) => {
  const token = "live-pilot-stub-token-at-least-32-chars";
  const serverModule =
    (await import("../deploy/antigravity/server.mjs")) as unknown as {
      createPilotHandler: (
        deps: Record<string, unknown>,
      ) => (
        req: import("node:http").IncomingMessage,
        res: import("node:http").ServerResponse,
      ) => Promise<void>;
    };
  let calls = 0;
  const handler = serverModule.createPilotHandler({
    token: Buffer.from(token),
    promptsDir: new URL("../prompts", import.meta.url),
    async runAcp() {
      calls++;
      if (calls === 2) throw new Error("quota");
      return { data: { entries: [] }, model: "stub-pilot · low" };
    },
    async readQuota() {
      return { groups: [] };
    },
  });
  const server = createServer((req, res) => {
    void handler(req, res);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(
    () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      ),
  );
  const { port } = server.address() as AddressInfo;
  const config = {
    pilotUrl: `http://127.0.0.1:${port}`,
    pilotToken: token,
    preference: "fast" as const,
  };

  const avail = await checkPilotAvailability(config);
  assert.deepEqual(avail, { reachable: true, busy: false, status: 200 });

  const budget = createRequestBudget(2);
  const outputSchema = {
    type: "object",
    properties: { entries: { type: "array" } },
  };
  const okRecord = await capturePilotLearnCall({
    config,
    budget,
    label: "ok-batch",
    taskId: "combined",
    data: { level: "B2", candidates: [] },
    outputSchema,
  });
  assert.equal(okRecord.ok, true);
  assert.equal(okRecord.effectiveModel, "stub-pilot · low");
  assert.equal(okRecord.promptVersion, "v2");
  assert.match(okRecord.assembledHash ?? "", /^[a-f0-9]{64}$/);
  assert.equal(okRecord.tokenSource, "unavailable");
  assert.equal(okRecord.totalTokens, null);

  // Quota error still counts against budget.
  const errRecord = await capturePilotLearnCall({
    config,
    budget,
    label: "quota-batch",
    taskId: "combined",
    data: { level: "B2", candidates: [] },
    outputSchema,
  });
  assert.equal(errRecord.ok, false);
  assert.equal(errRecord.errorKind, "quota");
  assert.equal(budget.snapshot().consumed, 2);

  // Third call blocked before touching HTTP server.
  await assert.rejects(
    capturePilotLearnCall({
      config,
      budget,
      label: "over-budget",
      taskId: "combined",
      data: { level: "B2", candidates: [] },
      outputSchema,
    }),
    (error: unknown) => error instanceof BudgetExhaustedError,
  );
  assert.equal(calls, 2);

  // Unreachable port returns reachable: false cleanly.
  const dead = await checkPilotAvailability({
    pilotUrl: "http://127.0.0.1:1",
    pilotToken: token,
    timeoutMs: 1000,
  });
  assert.equal(dead.reachable, false);
});

test("vocabulary@v3 draft contract validates occurrenceIndex and Pilot B passage offsets", () => {
  for (const passage of PILOT_B_PASSAGES) {
    for (const expected of passage.expectedOccurrences) {
      const sentence = passage.sentences.find(
        (s) => s.id === expected.sentenceId,
      )!;
      const resolved = resolveCandidateOccurrence(sentence, {
        form: expected.form,
        occurrenceIndex: expected.occurrenceIndex,
      });
      assert.equal(resolved.status, "resolved");
      if (resolved.status === "resolved") {
        assert.equal(resolved.startOffset, expected.startOffset);
        assert.equal(resolved.endOffset, expected.endOffset);
      }
    }
  }

  assert.equal(
    vocabularyV3OutputSchema.safeParse({
      candidates: [
        {
          lemma: "record",
          form: "record",
          sentenceId: "s1",
          occurrenceIndex: 1,
        },
      ],
    }).success,
    true,
  );
  assert.equal(
    vocabularyV3OutputSchema.safeParse({
      candidates: [
        // Missing required occurrenceIndex
        { lemma: "record", form: "record", sentenceId: "s1" },
      ],
    }).success,
    false,
  );
});

test("combinedOutputSchema matches authoritative prompt assembly hashes and persistent budget survives concurrency, retries and restarts", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "vokai-pilot-budget-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const ledgerPath = join(dir, "pilot.budget.json");

  const spec = resolvePromptSpec("combined");
  const assembled = assembleAuthoritativePrompt({
    taskId: spec.taskId,
    requestedVersion: spec.version,
    requestedTemplateHash: spec.templateHash,
    outputSchema: combinedOutputSchema as {
      properties?: Record<string, unknown>;
    },
    serializedInput: "",
  });
  assert.equal(assembled.ok, true);
  if (assembled.ok) {
    assert.match(assembled.trace.assembledHash, /^[a-f0-9]{64}$/);
    assert.equal(assembled.trace.templateHash, spec.templateHash);
  }

  // Concurrency cap: 5 simultaneous claims with limit 2 allow strictly 2 calls.
  const token = "concurrency-token-at-least-32-characters!!";
  const serverModule =
    (await import("../deploy/antigravity/server.mjs")) as unknown as {
      createPilotHandler: (
        deps: Record<string, unknown>,
      ) => (
        req: import("node:http").IncomingMessage,
        res: import("node:http").ServerResponse,
      ) => Promise<void>;
    };
  let serverCalls = 0;
  const handler = serverModule.createPilotHandler({
    token: Buffer.from(token),
    promptsDir: new URL("../prompts", import.meta.url),
    async runAcp() {
      serverCalls++;
      return { data: { entries: [] }, model: "stub-model" };
    },
    async readQuota() {
      return { groups: [] };
    },
  });
  const server = createServer((req, res) => {
    void handler(req, res);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(
    () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      ),
  );
  const { port } = server.address() as AddressInfo;
  const config = {
    pilotUrl: `http://127.0.0.1:${port}`,
    pilotToken: token,
    preference: "fast" as const,
  };

  const budget1 = createRequestBudget(3, { ledgerPath });
  const results = await Promise.allSettled(
    Array.from({ length: 5 }, (_, idx) =>
      capturePilotLearnCall({
        config,
        budget: budget1,
        label: `concurrent-${idx}`,
        taskId: "combined",
        data: { level: "B2", candidates: [] },
        outputSchema: combinedOutputSchema,
      }),
    ),
  );
  const fulfilled = results.filter((r) => r.status === "fulfilled");
  const rejected = results.filter((r) => r.status === "rejected");
  assert.equal(fulfilled.length, 3);
  assert.equal(rejected.length, 2);
  assert.ok(
    rejected.every(
      (r) =>
        r.status === "rejected" && r.reason instanceof BudgetExhaustedError,
    ),
  );
  assert.equal(budget1.snapshot().mode, "persistent");
  assert.equal(budget1.snapshot().consumed, 3);
  assert.ok(serverCalls <= 3);

  // Simulated restart reading the same ledger refuses further calls even if caller requests higher limit.
  budget1.release();
  const restarted = createRequestBudget(12, { ledgerPath });
  assert.equal(restarted.snapshot().limit, 3);
  assert.equal(restarted.snapshot().consumed, 3);
  assert.equal(restarted.snapshot().remaining, 0);
  assert.throws(
    () => restarted.claim("after-restart"),
    (error: unknown) => error instanceof BudgetExhaustedError,
  );
  restarted.release();
});
