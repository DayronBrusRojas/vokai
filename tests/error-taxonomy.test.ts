import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { readdir, readFile } from "node:fs/promises";
import test, { mock } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { z } from "zod";
import {
  PilotBusyError,
  pilotCall,
  pilotLanguageModel,
} from "../src/agents/pilot.ts";
import { runStructured } from "../src/workflow/generation/model-requests.ts";
import {
  AgentFailure,
  agentFailureHttpStatus,
  agentFailureKind,
  agentFailurePolicy,
  shouldPauseJob,
} from "../src/domain/agent-runtime.ts";
import type { LanguageModelProvider } from "../src/domain/providers.ts";
import {
  claimJob,
  enqueue,
  finishJob,
  getDeck,
  isTransientDeckStorageError,
  pauseLeasedJob,
  retryDeck,
} from "../src/storage/decks.ts";
import { analyzeRecovered } from "../src/workflow/analyze.ts";
import { safeGenerationMessage } from "../src/workflow/generate.ts";

function setupPilotEnv(t: test.TestContext) {
  const prevEnv = {
    db: process.env.DATABASE_URL,
    origin: process.env.VOKAI_AGENT_PILOT_ORIGIN,
    url: process.env.VOKAI_AGENT_PILOT_URL,
    token: process.env.VOKAI_AGENT_PILOT_TOKEN,
  };
  const globalStore = globalThis as typeof globalThis & { vokaiPool?: unknown };
  const prevPool = globalStore.vokaiPool;

  process.env.DATABASE_URL = "in-memory";
  process.env.VOKAI_AGENT_PILOT_ORIGIN = "http://localhost:3000";
  process.env.VOKAI_AGENT_PILOT_URL = "http://127.0.0.1:3812";
  process.env.VOKAI_AGENT_PILOT_TOKEN =
    "taxonomy-test-token-with-at-least-32-chars";

  let sessionInvalidations = 0;
  globalStore.vokaiPool = {
    async query(sql: string) {
      if (sql.startsWith("UPDATE vokai_agent_pilot")) sessionInvalidations++;
      return {
        rows: [
          {
            name: "Pilot Test",
            attached: true,
            verified: true,
            last_checked: null,
            reasoning_mode: "fast",
            provider: "antigravity",
            primary_agent: false,
          },
        ],
      };
    },
  };

  t.after(() => {
    if (prevPool === undefined) delete globalStore.vokaiPool;
    else globalStore.vokaiPool = prevPool;
    if (prevEnv.db === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevEnv.db;
    if (prevEnv.origin === undefined)
      delete process.env.VOKAI_AGENT_PILOT_ORIGIN;
    else process.env.VOKAI_AGENT_PILOT_ORIGIN = prevEnv.origin;
    if (prevEnv.url === undefined) delete process.env.VOKAI_AGENT_PILOT_URL;
    else process.env.VOKAI_AGENT_PILOT_URL = prevEnv.url;
    if (prevEnv.token === undefined) delete process.env.VOKAI_AGENT_PILOT_TOKEN;
    else process.env.VOKAI_AGENT_PILOT_TOKEN = prevEnv.token;
  });

  return { getSessionInvalidations: () => sessionInvalidations };
}

test("H06: pilot/runtime classify quota, busy, session, HTML 502, network, timeout, cancelled and invalid with strict retry policies", async (t) => {
  const state = setupPilotEnv(t);
  let respond: () => Promise<Response> | Response = () =>
    new Response("{}", { status: 200 });
  const fetchMock = mock.method(globalThis, "fetch", async () => respond());
  t.after(() => fetchMock.mock.restore());

  const provider = await pilotLanguageModel(crypto.randomUUID());
  const schema = z.object({ gloss: z.string() });

  // 1. HTTP 429 quota -> no retry, pauseJob, HTTP 429
  let calls = 0;
  respond = () => {
    calls++;
    return new Response(JSON.stringify({ error: "quota" }), { status: 429 });
  };
  await assert.rejects(
    runStructured(provider, schema, "", {}, new AbortController().signal),
    (err: unknown) => err instanceof AgentFailure && err.kind === "quota",
  );
  assert.equal(calls, 1);
  assert.equal(shouldPauseJob("quota"), true);
  assert.equal(agentFailureHttpStatus("quota"), 429);

  // 2. HTTP 409 busy -> PilotBusyError extends AgentFailure("busy"), no retry, pauseJob, safe message
  calls = 0;
  respond = () => {
    calls++;
    return new Response(JSON.stringify({ error: "busy" }), { status: 409 });
  };
  await assert.rejects(
    runStructured(provider, schema, "", {}, new AbortController().signal),
    (err: unknown) =>
      err instanceof PilotBusyError &&
      err instanceof AgentFailure &&
      err.kind === "busy",
  );
  assert.equal(calls, 1);
  assert.equal(shouldPauseJob("busy"), true);
  assert.equal(agentFailureHttpStatus("busy"), 409);
  assert.equal(agentFailureKind(new PilotBusyError()), "busy");
  assert.match(safeGenerationMessage(new PilotBusyError()), /otra solicitud/i);

  // 3. Invalid provider session (HTTP 401) -> no retry, invalidates pilot only, API does NOT return 401
  calls = 0;
  respond = () => {
    calls++;
    return new Response(JSON.stringify({ error: "session" }), { status: 401 });
  };
  await assert.rejects(
    runStructured(provider, schema, "", {}, new AbortController().signal),
    (err: unknown) => err instanceof AgentFailure && err.kind === "session",
  );
  assert.equal(calls, 1);
  assert.equal(state.getSessionInvalidations(), 1);
  assert.equal(shouldPauseJob("session"), true);
  assert.notEqual(agentFailureHttpStatus("session"), 401);
  assert.match(
    new AgentFailure("session").message,
    /tu sesión en Vokai sigue abierta/i,
  );

  // 4. HTTP 502 with HTML -> bad_gateway (NOT invalid), preserves SyntaxError cause, no HTML leaked
  calls = 0;
  respond = () => {
    calls++;
    return new Response("<html>502 Bad Gateway internal-host:3812</html>", {
      status: 502,
      headers: { "Content-Type": "text/html" },
    });
  };
  await assert.rejects(
    runStructured(provider, schema, "", {}, new AbortController().signal),
    (err: unknown) =>
      err instanceof AgentFailure &&
      err.kind === "bad_gateway" &&
      !err.message.includes("internal-host") &&
      !err.message.includes("<html>") &&
      err.cause instanceof Error,
  );
  assert.equal(calls, 2);
  assert.equal(agentFailureHttpStatus("bad_gateway"), 502);

  // 5. Default client timeout without caller signal -> timeout (NOT unavailable)
  respond = async () => {
    throw new DOMException("timed out", "TimeoutError");
  };
  await assert.rejects(
    pilotCall("/check", "POST"),
    (err: unknown) =>
      err instanceof AgentFailure &&
      err.kind === "timeout" &&
      err.cause instanceof Error,
  );
  assert.equal(agentFailureHttpStatus("timeout"), 504);

  // 6. Network transport error -> network (NOT unavailable or session)
  calls = 0;
  respond = async () => {
    calls++;
    throw new TypeError("fetch failed");
  };
  await assert.rejects(
    runStructured(provider, schema, "", {}, new AbortController().signal),
    (err: unknown) =>
      err instanceof AgentFailure &&
      err.kind === "network" &&
      err.cause instanceof TypeError,
  );
  assert.equal(calls, 2);
  assert.equal(agentFailurePolicy("network").retryable, true);

  // 7. Cancelled AbortSignal -> cancelled (NOT timeout), 0 retries, tracked as "interrupted"
  const abortController = new AbortController();
  const outcomes: string[] = [];
  const cancelProvider: LanguageModelProvider = {
    id: "cancel-provider",
    capabilities: ["structuredOutput"],
    requiresApiKey: false,
    billingMode: "local",
    async trackAttempt() {
      return async (outcome) => {
        outcomes.push(outcome);
      };
    },
    async generate() {
      abortController.abort(new DOMException("user cancelled", "AbortError"));
      throw new DOMException("user cancelled", "AbortError");
    },
  };
  await assert.rejects(
    runStructured(cancelProvider, schema, "", {}, abortController.signal),
    (err: unknown) => agentFailureKind(err) === "cancelled",
  );
  assert.deepEqual(outcomes, ["interrupted"]);

  // 8. Invalid linguistic output (ZodError) -> invalid, bounded retry, preserves cause
  let invalidCalls = 0;
  const invalidProvider: LanguageModelProvider = {
    id: "invalid-provider",
    capabilities: ["structuredOutput"],
    requiresApiKey: false,
    billingMode: "local",
    async generate() {
      invalidCalls++;
      return { wrongField: 123 };
    },
  };
  await assert.rejects(
    runStructured(
      invalidProvider,
      schema,
      "",
      {},
      new AbortController().signal,
    ),
    (err: unknown) =>
      err instanceof AgentFailure &&
      err.kind === "invalid" &&
      err.cause instanceof z.ZodError,
  );
  assert.equal(invalidCalls, 2);
});

test("H06: analyzeRecovered accepts a short grounded reading and propagates quota/session/busy", async () => {
  const shortDoc = await analyzeRecovered(
    {
      state: "SUCCESS",
      attributions: [],
      warnings: [],
      timing: {},
      markupNarration: true,
      blocks: [
        {
          id: "b1",
          text: "The cat and the dog are in the garden with the lantern.",
        },
      ],
      languageHint: "en",
    },
    "B2",
    async () => {},
    new AbortController().signal,
    undefined,
    "reader",
  );
  assert.equal(shortDoc.state, "SUCCESS");

  const longBlock = {
    id: "b1",
    text: "The traveler walked slowly down the quiet street and looked at every window, remembering the rain that had fallen across the harbor many winters ago while ships rested near the pier.",
  };
  for (const kind of ["quota", "session", "busy"] as const) {
    const provider: LanguageModelProvider = {
      id: "fail-provider",
      capabilities: ["structuredOutput"],
      requiresApiKey: false,
      billingMode: "local",
      async generate() {
        throw new AgentFailure(kind);
      },
    };
    await assert.rejects(
      analyzeRecovered(
        {
          state: "SUCCESS",
          attributions: [],
          warnings: [],
          timing: {},
          blocks: [longBlock],
        },
        "B2",
        async () => {},
        new AbortController().signal,
        provider,
        "deck",
      ),
      (err: unknown) => err instanceof AgentFailure && err.kind === kind,
    );
  }
});

test("H06: pilot server maps timeout to HTTP 504 and unavailable to HTTP 503", async (t) => {
  const token = "server-timeout-token-at-least-32-chars!!";
  const serverModule =
    (await import("../deploy/antigravity/server.mjs")) as unknown as {
      createPilotHandler: (
        deps: Record<string, unknown>,
      ) => (
        req: import("node:http").IncomingMessage,
        res: import("node:http").ServerResponse,
      ) => Promise<void>;
    };
  let failure = "timeout";
  const handler = serverModule.createPilotHandler({
    token: Buffer.from(token),
    promptsDir: new URL("../prompts", import.meta.url),
    async runAcp() {
      throw new Error(failure);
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

  const timeoutRes = await fetch(`http://127.0.0.1:${port}/check`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(timeoutRes.status, 504);
  assert.deepEqual(await timeoutRes.json(), { error: "timeout" });

  failure = "unavailable";
  const unavailableRes = await fetch(`http://127.0.0.1:${port}/check`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(unavailableRes.status, 503);
  assert.deepEqual(await unavailableRes.json(), { error: "unavailable" });
});

test("H06: db/025_error_kind persists error_kind across pause, finish, retry and upgrades from 001..024", async (t) => {
  const db = new PGlite();
  const files = (await readdir("db"))
    .filter((name) => name.endsWith(".sql"))
    .sort();
  for (const file of files.filter((f) => f !== "025_error_kind.sql")) {
    await db.exec(await readFile(`db/${file}`, "utf8"));
  }
  await db.exec(await readFile("db/025_error_kind.sql", "utf8"));

  const previousUrl = process.env.DATABASE_URL;
  const globalStore = globalThis as typeof globalThis & { vokaiPool?: unknown };
  const previousPool = globalStore.vokaiPool;
  process.env.DATABASE_URL = "in-memory";
  globalStore.vokaiPool = {
    query: (text: string, params?: unknown[]) => db.query(text, params),
    connect: async () => ({
      query: (text: string, params?: unknown[]) => db.query(text, params),
      release() {},
    }),
  };
  t.after(async () => {
    if (previousPool === undefined) delete globalStore.vokaiPool;
    else globalStore.vokaiPool = previousPool;
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUrl;
    await db.close();
  });

  const pgErr = Object.assign(new Error("connection terminated"), {
    code: "57P01",
  });
  assert.equal(isTransientDeckStorageError(pgErr), true);
  assert.equal(shouldPauseJob("storage_failure"), true);

  const owner = crypto.randomUUID();
  const id = crypto.randomUUID();
  await enqueue(owner, {
    requestId: id,
    title: "Error kind deck",
    level: "B2",
    maxCards: 2,
    source: {
      kind: "text",
      text: "Some sample English text for storage test.",
    },
    voice: "af_heart",
    speed: 1,
  });

  const job1 = await claimJob();
  assert.ok(job1);
  await pauseLeasedJob(
    job1,
    new AgentFailure("storage_failure").message,
    "storage_failure",
  );
  const paused = await getDeck(owner, id);
  assert.equal(paused?.stage, "paused");
  assert.equal(paused?.errorKind, "storage_failure");

  assert.equal(await retryDeck(owner, id), true);
  const queued = await getDeck(owner, id);
  assert.equal(queued?.stage, "queued");
  assert.equal(queued?.errorKind, null);

  const job2 = await claimJob();
  assert.ok(job2);
  await finishJob(job2, {
    error: new AgentFailure("bad_gateway").message,
    errorKind: "bad_gateway",
  });
  const errored = await getDeck(owner, id);
  assert.equal(errored?.stage, "error");
  assert.equal(errored?.errorKind, "bad_gateway");
});
