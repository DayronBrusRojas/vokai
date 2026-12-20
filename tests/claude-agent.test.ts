import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import {
  classifyFailure,
  readAuthStatus,
  readResult,
  turnArgs,
} from "../deploy/claude/claude.mjs";
import { resolvePromptSpec } from "../prompts/registry.mjs";
import { pilotLanguageModel } from "../src/agents/pilot.ts";
import { AgentFailure } from "../src/domain/agent-runtime.ts";
import {
  claimConnection,
  recordCheck,
} from "../src/modules/agent-connections/server.ts";
import { runStructured } from "../src/workflow/generate.ts";
import { meaningsSchema } from "../src/workflow/generation/model-requests.ts";
import {
  call,
  factories,
  learnBody,
  serve,
  setEnv,
  TOKEN,
} from "./support/agent-services.ts";

const envelope = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    type: "result",
    subtype: "success",
    is_error: false,
    num_turns: 1,
    result: '```json\n{"entries":[]}\n```',
    permission_denials: [],
    total_cost_usd: 0.01,
    usage: {
      input_tokens: 12,
      cache_creation_input_tokens: 100,
      cache_read_input_tokens: 900,
      output_tokens: 40,
    },
    modelUsage: { "claude-sonnet-test": { inputTokens: 12 } },
    ...overrides,
  });

test("Claude Code turns run text-only with the mapped effort and no permission bypass", () => {
  const args = turnArgs("advanced", "opus");
  assert.deepEqual(args.slice(0, 5), [
    "-p",
    "--output-format",
    "json",
    "--tools",
    "",
  ]);
  assert.equal(args[args.indexOf("--effort") + 1], "high");
  assert.equal(args[args.indexOf("--model") + 1], "opus");
  for (const flag of [
    "--strict-mcp-config",
    "--disable-slash-commands",
    "--safe-mode",
    "--no-session-persistence",
  ])
    assert.ok(args.includes(flag), flag);
  assert.ok(!args.some((arg) => /bare|dangerously|bypass/i.test(arg)));
  assert.ok(!turnArgs("fast").includes("--model"));
  assert.equal(
    turnArgs("fast")[turnArgs("fast").indexOf("--effort") + 1],
    "low",
  );
});

test("Claude Code results report only measured telemetry and reject tool use", () => {
  const ok = readResult(envelope(), "balanced");
  assert.deepEqual(ok.data, { entries: [] });
  assert.equal(ok.model, "claude-sonnet-test");
  assert.equal(ok.transmittedEffort, "medium");
  assert.equal("effort" in ok, false);
  assert.deepEqual(ok.usage, {
    inputTokens: 1012,
    outputTokens: 40,
    cachedInputTokens: 900,
    cacheWriteInputTokens: 100,
    totalTokens: 1052,
  });
  assert.equal("total_cost_usd" in ok, false, "plan estimates are not charges");
  const bare = readResult(
    envelope({ usage: undefined, modelUsage: undefined }),
  );
  assert.equal(bare.model, undefined);
  assert.equal(bare.usage.totalTokens, undefined);

  const fails = (value: string, kind: string) =>
    assert.throws(() => readResult(value), new RegExp(`^Error: ${kind}$`));
  fails(envelope({ permission_denials: [{ tool_name: "Bash" }] }), "invalid");
  fails(envelope({ num_turns: 2 }), "invalid");
  fails(envelope({ result: "not json" }), "invalid");
  fails("partial {", "invalid");
  fails(
    envelope({
      is_error: true,
      result: "Claude AI usage limit reached|1766000000",
    }),
    "quota",
  );
  fails(
    envelope({
      is_error: true,
      result: "OAuth token has expired. Please run /login",
    }),
    "session",
  );
  // Verbatim from Claude Code 2.1.318 in the ARM64 image without a session.
  fails(
    envelope({
      is_error: true,
      result: "Not logged in · Please run /login",
      usage: { input_tokens: 0, output_tokens: 0 },
      modelUsage: {},
    }),
    "session",
  );
  fails(
    envelope({ subtype: "error_during_execution", result: "" }),
    "unavailable",
  );
  assert.equal(classifyFailure("API Error: 529 overloaded"), "unavailable");
});

test("only a signed-in Claude subscription counts as a session", () => {
  assert.doesNotThrow(() =>
    readAuthStatus(
      JSON.stringify({ loggedIn: true, authMethod: "claude.ai", email: "x" }),
    ),
  );
  assert.throws(
    () =>
      readAuthStatus(JSON.stringify({ loggedIn: true, authMethod: "console" })),
    /session/,
  );
  assert.throws(
    () => readAuthStatus(JSON.stringify({ loggedIn: false })),
    /session/,
  );
  assert.throws(() => readAuthStatus("Not logged in"), /unavailable/);
});

test("the Claude service shares prompt assembly, forwards the model and has no Vokai sign-in", async (t) => {
  const make = await factories();
  const seen: unknown[] = [];
  let session = true;
  const url = await serve(
    t,
    make.claude({
      version: "2.1.318",
      runTurn: async (
        _s: AbortSignal,
        prompt: string,
        preference: string,
        options: { model?: string },
      ) => {
        seen.push({
          preference,
          model: options?.model,
          hasRegistry: prompt.includes("Input data:"),
        });
        return {
          data: { entries: [] },
          model: "claude-test",
          effort: "medium",
        };
      },
      checkSession: async () => {
        if (!session) throw new Error("session");
      },
    }),
  );
  const learned = await call(url, "/learn", {
    ...learnBody("balanced"),
    model: "opus",
  });
  assert.equal(learned.status, 200);
  const body = await learned.json();
  assert.deepEqual(body.harness, { name: "claude-code", version: "2.1.318" });
  assert.equal(body.prompt.taskId, "meanings");
  assert.deepEqual(seen, [
    { preference: "balanced", model: "opus", hasRegistry: true },
  ]);
  assert.equal(
    (await call(url, "/learn", { ...learnBody(), model: "../../etc" })).status,
    400,
  );
  assert.equal(seen.length, 1);
  assert.equal((await call(url, "/login/start", {})).status, 404);
  assert.equal((await call(url, "/check")).status, 200);
  session = false;
  assert.equal((await call(url, "/check")).status, 401);
});

test("a Claude connection records route, effort, harness and reported tokens", async (t) => {
  const db = new PGlite();
  for (const file of (await readdir("db"))
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await db.exec(await readFile(`db/${file}`, "utf8"));
  const store = globalThis as typeof globalThis & { vokaiPool?: unknown };
  const previous = store.vokaiPool;
  store.vokaiPool = {
    query: (text: string, params?: unknown[]) => db.query(text, params),
  };
  t.after(async () => {
    if (previous === undefined) delete store.vokaiPool;
    else store.vokaiPool = previous;
    await db.close();
  });
  const make = await factories();
  const state: { failure?: string } = {};
  const url = await serve(
    t,
    make.claude({
      version: "2.1.318",
      runTurn: async () => {
        if (state.failure) throw new Error(state.failure);
        return {
          data: {
            entries: [
              {
                candidate: 1,
                partOfSpeech: "noun",
                gloss: "portable lamp",
                example: "She lifted the lantern.",
                difficulty: "medium",
                cefr: "B1",
                register: "neutral",
                pronunciationVariant: 1,
                visualStrategy: "none",
                concept: "",
                visualDescription: "",
                visualQuery: "",
                altVisualQuery: "",
                generationPrompt: "",
                requiredVisualElements: [],
                sceneKeywords: [],
                avoidTerms: [],
                reasoning: "",
                confidence: 0.9,
                suitability: "omit",
              },
            ],
          },
          model: "claude-test",
          effort: "high",
          usage: {
            inputTokens: 30,
            outputTokens: 10,
            cachedInputTokens: 5,
            totalTokens: 40,
          },
        };
      },
    }),
  );
  setEnv(t, {
    DATABASE_URL: "in-memory",
    VOKAI_AGENT_PILOT_ORIGIN: "http://localhost:3000",
    VOKAI_AGENT_PILOT_TOKEN: TOKEN,
    VOKAI_AGENT_PILOT_URL: null,
    VOKAI_CODEX_PILOT_URL: null,
    VOKAI_CLAUDE_PILOT_URL: url,
  });
  const owner = crypto.randomUUID();
  await claimConnection(owner, "claude", "claude", "Claude Code");
  await recordCheck(owner, "claude", true, true);
  await db.query(
    "UPDATE vokai_agent_pilot SET reasoning_mode='advanced', model='opus'",
  );
  const jobId = crypto.randomUUID();
  const provider = await pilotLanguageModel(owner, {
    jobId,
    operation: "generation",
  });
  assert.equal(provider.id, "claude");
  const value = await runStructured(
    provider,
    meaningsSchema,
    "",
    { candidates: [] },
    new AbortController().signal,
    undefined,
    resolvePromptSpec("meanings"),
  );
  assert.equal(value.entries[0].gloss, "portable lamp");
  const {
    rows: [row],
  } = await db.query<Record<string, unknown>>(
    `SELECT provider, account_id, requested_mode, requested_model, route_reason, reported_effort,
            harness_version, model, input_tokens, output_tokens, cached_input_tokens, total_tokens, token_source
       FROM vokai_agent_execution WHERE job_id=$1`,
    [jobId],
  );
  const {
    rows: [connection],
  } = await db.query<{ id: string }>("SELECT id FROM vokai_agent_pilot");
  assert.deepEqual(
    {
      ...row,
      input_tokens: Number(row.input_tokens),
      output_tokens: Number(row.output_tokens),
      cached_input_tokens: Number(row.cached_input_tokens),
      total_tokens: Number(row.total_tokens),
    },
    {
      provider: "claude",
      account_id: connection.id,
      requested_mode: "advanced",
      requested_model: "opus",
      route_reason: "order",
      reported_effort: "high",
      harness_version: "2.1.318",
      model: "claude-test",
      input_tokens: 30,
      output_tokens: 10,
      cached_input_tokens: 5,
      total_tokens: 40,
      token_source: "provider",
    },
  );

  state.failure = "quota";
  await assert.rejects(
    runStructured(
      await pilotLanguageModel(owner, { jobId, operation: "generation" }),
      meaningsSchema,
      "",
      { candidates: [] },
      new AbortController().signal,
      undefined,
      resolvePromptSpec("meanings"),
    ),
    (error: unknown) => error instanceof AgentFailure && error.kind === "quota",
  );
});
