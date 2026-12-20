import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  planComparison,
  type CompareManifest,
} from "../evals/runners/live-compare.ts";
import {
  BudgetExhaustedError,
  capturePilotLearnCall,
  checkPilotAvailability,
  checkPilotSession,
  createRequestBudget,
  LedgerLockedError,
  UnreconciledAttemptError,
} from "../evals/runners/live-pilot.ts";
import { loadDevSubset } from "../evals/datasets/load.ts";
import {
  assembleAuthoritativePrompt,
  resolvePromptSpec,
} from "../prompts/registry.mjs";
import {
  combinedOutputSchema,
  combinedSchema,
} from "../src/workflow/generation/model-requests.ts";

const token = "budget-test-token-with-at-least-32-chars";

async function tempLedger(t: test.TestContext) {
  const dir = await mkdtemp(join(tmpdir(), "vokai-ledger-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return join(dir, "budget.json");
}

async function stub(
  t: test.TestContext,
  answer: (body: Record<string, unknown>) => unknown,
) {
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify(answer(raw ? JSON.parse(raw) : {})));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

test("availability and session require affirmative protocol fields", async (t) => {
  let body: unknown = { connected: false };
  const config = { pilotUrl: await stub(t, () => body), pilotToken: token };
  assert.equal((await checkPilotSession(config)).connected, false);
  assert.equal((await checkPilotAvailability(config)).reachable, false);
  body = { busy: false, connected: true };
  assert.equal((await checkPilotSession(config)).connected, true);
  assert.equal((await checkPilotAvailability(config)).busy, false);
});

test("a released ledger cannot overwrite its successor or reclassify a claim", async (t) => {
  const ledgerPath = await tempLedger(t);
  const old = createRequestBudget(4, { ledgerPath });
  const pending = old.claim("before");
  assert.throws(() => old.reconcile(1, "too soon"), /in-flight/);
  old.release();
  const next = createRequestBudget(4, { ledgerPath });
  assert.throws(() => old.settle(pending, { ok: true }), /released/);
  assert.throws(() => old.claim("stale"), /released/);
  assert.throws(() => old.reconcile(1, "stale"), /released/);
  assert.throws(() => next.settle(pending, { ok: true }), /previous/);
  next.reconcile(1, "counted");
  const ticket = next.claim("second");
  next.settle(ticket, { ok: false });
  assert.throws(() => next.settle(ticket, { ok: true }), /completed/);
  next.release();
  const stored = JSON.parse(await readFile(ledgerPath, "utf8"));
  assert.deepEqual(
    stored.claims.map((x: { outcome: string }) => x.outcome),
    ["reconciled", "failed"],
  );
  for (const broken of [
    { ...stored, version: 3 },
    {
      ...stored,
      claims: [stored.claims[0], { ...stored.claims[1], outcome: "guess" }],
    },
  ]) {
    await writeFile(ledgerPath, JSON.stringify(broken));
    assert.throws(() => createRequestBudget(4, { ledgerPath }), /Invalid/);
  }
});

function trace() {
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
  return assembled.ok ? assembled.trace : spec;
}

test("capture rejects a well-formed but wrong assembled hash and schema-invalid data", async (t) => {
  const correct = trace();
  let mode: "zeros" | "invalid" | "ok" = "zeros";
  const pilotUrl = await stub(t, () => ({
    data: mode === "invalid" ? { unexpected: true } : { entries: [] },
    model: "stub",
    usage: { inputTokens: 10, outputTokens: 4, totalTokens: 14 },
    harness: { name: "stub-cli", version: "1.0.0" },
    prompt: {
      ...correct,
      assembledHash: mode === "zeros" ? "0".repeat(64) : correct.assembledHash,
    },
  }));
  const budget = createRequestBudget(3);
  const call = () =>
    capturePilotLearnCall({
      config: { pilotUrl, pilotToken: token },
      budget,
      provider: "claude",
      label: mode,
      taskId: "combined",
      data: { level: "B2", candidates: [] },
      outputSchema: combinedOutputSchema,
      validate: (data) => combinedSchema.safeParse(data).success,
    });

  const zeros = await call();
  assert.equal(zeros.transportOk, true);
  assert.equal(zeros.traceMatch, false);
  assert.equal(zeros.ok, false);
  assert.equal(zeros.errorKind, "prompt_trace_mismatch");
  assert.equal(zeros.rawData, null);
  assert.equal(zeros.assembledHash, "0".repeat(64));

  mode = "invalid";
  const invalid = await call();
  assert.equal(invalid.traceMatch, true);
  assert.equal(invalid.schemaValid, false);
  assert.equal(invalid.errorKind, "schema_invalid");

  mode = "ok";
  const ok = await call();
  assert.equal(ok.ok, true);
  assert.equal(ok.provider, "claude");
  assert.equal(ok.harnessVersion, "1.0.0");
  assert.equal(ok.tokenSource, "provider");
  assert.equal(ok.totalTokens, 14);
  assert.deepEqual(
    budget.claims().map((claim) => claim.outcome),
    ["failed", "failed", "ok"],
  );
});

test("a persistent ledger has one owner, blocks after a crash and refuses request 13 after restart", async (t) => {
  const ledgerPath = await tempLedger(t);
  const first = createRequestBudget(12, { ledgerPath });
  assert.throws(
    () => createRequestBudget(12, { ledgerPath }),
    (error: unknown) => error instanceof LedgerLockedError,
  );
  const claimed = first.claim("sent", "codex");
  first.settle(claimed, { ok: true });
  first.claim("crashed-mid-flight", "codex");
  first.release();

  // Restart: the second attempt has no outcome and may have reached Codex.
  const restarted = createRequestBudget(12, { ledgerPath });
  assert.throws(
    () => restarted.claim("next"),
    (error: unknown) =>
      error instanceof UnreconciledAttemptError &&
      error.attempts.join() === "2",
  );
  restarted.reconcile(2, "process killed; not replayed");
  for (let i = 3; i <= 12; i++)
    restarted.settle(restarted.claim(`call-${i}`), { ok: false });
  restarted.release();

  const again = createRequestBudget(52, { ledgerPath });
  assert.equal(again.snapshot().limit, 12);
  assert.throws(
    () => again.claim("thirteenth"),
    (error: unknown) => error instanceof BudgetExhaustedError,
  );
  again.release();
  const saved = JSON.parse(await readFile(ledgerPath, "utf8"));
  assert.equal(saved.claims[1].outcome, "reconciled");
});

test("a lock left by a dead process is replaced and corrupt ledgers fail closed", async (t) => {
  const ledgerPath = await tempLedger(t);
  await writeFile(`${ledgerPath}.lock`, `${hostname()}:999999:stale`);
  const budget = createRequestBudget(2, { ledgerPath });
  budget.settle(budget.claim("one"), { ok: true });
  budget.release();

  // Another container: its process IDs are invisible here, so it stays held.
  await writeFile(`${ledgerPath}.lock`, "other-container:1:held");
  assert.throws(
    () => createRequestBudget(2, { ledgerPath }),
    (error: unknown) => error instanceof LedgerLockedError,
  );
  await rm(`${ledgerPath}.lock`);

  await writeFile(
    ledgerPath,
    JSON.stringify({ version: 2, limit: 2, consumed: 5, claims: [] }),
  );
  assert.throws(() => createRequestBudget(2, { ledgerPath }), /Invalid/);
  await writeFile(ledgerPath, "{not json");
  assert.throws(() => createRequestBudget(2, { ledgerPath }), /Invalid/);
});

test("the global ceiling charges every study and stops before the child limit", async (t) => {
  const parent = createRequestBudget(2, { ledgerPath: await tempLedger(t) });
  const study = createRequestBudget(12, { parent });
  study.settle(study.claim("a"), { ok: true });
  study.settle(study.claim("b"), { ok: false, errorKind: "quota" });
  assert.throws(() => study.claim("c"), BudgetExhaustedError);
  assert.equal(study.snapshot().consumed, 2);
  assert.equal(parent.claims()[1].errorKind, "quota");
  parent.release();
});

test("comparison plan rotates providers between identical dev batches and fits the ceiling", async () => {
  const manifest = JSON.parse(
    await readFile("evals/experiments/provider-compare-v1.json", "utf8"),
  ) as CompareManifest;
  const plan = planComparison(
    manifest,
    new Set(["antigravity", "codex", "claude"]),
  );
  assert.equal(plan.length, 6);
  assert.deepEqual(
    plan.map((item) => `${item.batch}:${item.provider.id}`),
    [
      "1:antigravity",
      "1:codex",
      "1:claude",
      "2:codex",
      "2:claude",
      "2:antigravity",
    ],
  );
  assert.equal(planComparison(manifest, new Set(["codex"])).length, 2);
  assert.throws(() =>
    planComparison(
      { ...manifest, maxRequests: 5 },
      new Set(["antigravity", "codex", "claude"]),
    ),
  );
  const { cases, subsetHash } = await loadDevSubset(manifest.caseIds);
  assert.deepEqual(
    cases.map((item) => item.id),
    manifest.caseIds,
  );
  assert.match(subsetHash, /^[a-f0-9]{64}$/);
  await assert.rejects(
    loadDevSubset(["holdout-poly-01"]),
    /outside the dev split/,
  );
});

test("reconciling a study attempt also reconciles its global claim", async (t) => {
  const globalPath = await tempLedger(t);
  const studyPath = await tempLedger(t);
  const open = () => {
    const parent = createRequestBudget(52, { ledgerPath: globalPath });
    return {
      parent,
      study: createRequestBudget(12, { ledgerPath: studyPath, parent }),
    };
  };
  const first = open();
  first.study.claim("crashed", "codex");
  first.study.release();
  first.parent.release();

  const second = open();
  assert.throws(() => second.study.claim("next"), UnreconciledAttemptError);
  second.study.reconcile(1, "killed before an answer; not replayed");
  assert.deepEqual(second.parent.pending(), []);
  second.study.settle(second.study.claim("next"), { ok: true });
  assert.equal(second.parent.snapshot().consumed, 2);
  assert.equal(second.parent.claims()[0].outcome, "reconciled");
  second.study.release();
  second.parent.release();
});
