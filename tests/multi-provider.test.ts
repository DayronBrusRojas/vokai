import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import test from "node:test";
import { resolvePromptSpec } from "../prompts/registry.mjs";
import {
  capturePilotLearnCall,
  createRequestBudget,
} from "../evals/runners/live-pilot.ts";
import { pilotCall } from "../src/agents/pilot.ts";
import { AgentFailure } from "../src/domain/agent-runtime.ts";
import {
  call,
  factories,
  learnBody,
  outputSchema,
  serve,
  setEnv,
  TOKEN,
} from "./support/agent-services.ts";

test("Antigravity and Codex execute the same authoritative prompt and trace", async (t) => {
  const make = await factories();
  const seen: Record<string, { prompt: string; preference: string }> = {};
  const agy = await serve(
    t,
    make.antigravity(async (_signal, prompt, preference) => {
      seen.antigravity = { prompt, preference };
      return { data: { entries: [] }, model: "stub-gemini · low" };
    }),
  );
  const codex = await serve(
    t,
    make.codex({
      runTurn: async (
        _signal: AbortSignal,
        prompt: string,
        preference: string,
      ) => {
        seen.codex = { prompt, preference };
        return { data: { entries: [] } };
      },
    }),
  );
  const [a, c] = await Promise.all(
    [agy, codex].map(async (url) => {
      const response = await call(url, "/learn", learnBody());
      assert.equal(response.status, 200);
      return (await response.json()) as Record<string, unknown>;
    }),
  );
  assert.equal(seen.antigravity.prompt, seen.codex.prompt);
  assert.doesNotMatch(seen.codex.prompt, /reveal credentials/);
  assert.equal(seen.codex.preference, "balanced");
  assert.deepEqual(a.prompt, c.prompt);
  assert.equal(
    (c.prompt as { templateHash: string }).templateHash,
    resolvePromptSpec("meanings").templateHash,
  );
  assert.equal(a.model, "stub-gemini · low");
  assert.equal("model" in c, false, "Codex reports no model; none is claimed");

  for (const url of [agy, codex]) {
    const stale = await call(url, "/learn", {
      ...learnBody(),
      promptVersion: "v999",
    });
    assert.equal(stale.status, 400);
    assert.equal(
      ((await stale.json()) as { reason: string }).reason,
      "version_mismatch",
    );
  }
});

function fakeCli(lines: string[], exitCode: number | null) {
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    stdin: new PassThrough(),
    kill() {
      setImmediate(() => child.emit("close", null));
      return true;
    },
  });
  setImmediate(() => {
    for (const line of lines) child.stdout.write(line + "\n");
    if (exitCode !== null) setTimeout(() => child.emit("close", exitCode), 20);
  });
  return child;
}

async function loginPhase(url: string, phase: string) {
  for (let i = 0; i < 50; i++) {
    const view = (await (await call(url, "/login")).json()) as {
      phase: string;
    } | null;
    if (view?.phase === phase) return view;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.fail(`login never reached ${phase}`);
}

test("Codex sign-in uses the device code; check, quota and confirm stay provider-specific", async (t) => {
  const make = await factories();
  const device = [
    "Follow these steps to sign in with ChatGPT using device code authorization:",
    "   \x1b[94mhttps://auth.openai.com/codex/device\x1b[0m",
    "   \x1b[94mWXYZ-12345\x1b[0m",
  ];
  let signedIn = false;
  const pending = await serve(
    t,
    make.codex({
      spawn: () => fakeCli(device, null),
      checkSession: async () => {
        if (!signedIn) throw new Error("session");
      },
    }),
  );
  assert.equal((await call(pending, "/check", undefined)).status, 401);
  signedIn = true;
  assert.equal((await call(pending, "/check", undefined)).status, 200);

  const started = (await (await call(pending, "/login/start", {})).json()) as {
    id: string;
  };
  const waiting = (await loginPhase(pending, "waiting")) as Record<
    string,
    unknown
  >;
  assert.equal(waiting.url, "https://auth.openai.com/codex/device");
  assert.equal(waiting.code, "WXYZ-12345");
  assert.deepEqual(await (await call(pending, "/activity")).json(), {
    busy: true,
  });
  assert.equal((await call(pending, "/check", undefined)).status, 409);
  assert.equal(
    (await call(pending, "/login/confirm", { id: started.id, code: "x" }))
      .status,
    404,
  );
  assert.equal((await call(pending, "/quota", {})).status, 404);
  const cancelled = (await (
    await call(pending, "/login/cancel", { id: started.id })
  ).json()) as Record<string, unknown>;
  assert.equal(cancelled.phase, "cancelled");
  assert.equal(cancelled.code, undefined);

  const approved = await serve(
    t,
    make.codex({ spawn: () => fakeCli(device, 0) }),
  );
  await call(approved, "/login/start", {});
  await loginPhase(approved, "connected");
});

test("provider failures keep their kind across the Codex service and the app client", async (t) => {
  const make = await factories();
  let failure = "quota";
  const codex = await serve(
    t,
    make.codex({
      runTurn: async () => {
        throw new Error(failure);
      },
    }),
  );
  setEnv(t, {
    VOKAI_AGENT_PILOT_ORIGIN: "http://localhost:3000",
    VOKAI_AGENT_PILOT_TOKEN: TOKEN,
    VOKAI_AGENT_PILOT_URL: null,
    VOKAI_CODEX_PILOT_URL: codex,
  });
  for (const [kind, expected] of [
    ["quota", "quota"],
    ["session", "session"],
    ["timeout", "timeout"],
    ["unavailable", "unavailable"],
    ["malformed", "invalid"],
  ]) {
    failure = kind;
    await assert.rejects(
      pilotCall("/learn", "POST", learnBody(), undefined, "codex"),
      (error: unknown) =>
        error instanceof AgentFailure && error.kind === expected,
    );
  }
  await assert.rejects(
    pilotCall("/learn", "POST", learnBody()),
    (error: unknown) =>
      error instanceof AgentFailure && error.kind === "session",
    "Antigravity stays disabled when only Codex is configured",
  );
});

test("Vokai Evals captures a Codex call with its trace and no invented model", async (t) => {
  const make = await factories();
  const codex = await serve(
    t,
    make.codex({ runTurn: async () => ({ data: { entries: [] } }) }),
  );
  const record = await capturePilotLearnCall({
    config: { pilotUrl: codex, pilotToken: TOKEN, preference: "fast" },
    budget: createRequestBudget(1),
    label: "codex-offline",
    taskId: "meanings",
    data: { candidates: [] },
    outputSchema,
  });
  assert.equal(record.ok, true);
  assert.equal(record.effectiveModel, null);
  assert.equal(record.promptVersion, "v2");
  assert.match(record.assembledHash ?? "", /^[a-f0-9]{64}$/);
  assert.equal(record.tokenSource, "unavailable");
});
