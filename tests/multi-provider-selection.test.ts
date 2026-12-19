import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { resolvePromptSpec } from "../prompts/registry.mjs";
import {
  activePilotService,
  choosePrimaryPilot,
  pilotLanguageModel,
} from "../src/agents/pilot.ts";
import { AgentFailure } from "../src/domain/agent-runtime.ts";
import { runStructured } from "../src/workflow/generate.ts";
import { meaningsSchema } from "../src/workflow/generation/model-requests.ts";
import { factories, serve, setEnv, TOKEN } from "./support/agent-services.ts";

const meaning = {
  candidate: 1,
  partOfSpeech: "noun",
  gloss: "portable lamp",
  example: "She lifted the lantern near the door.",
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
};

test("the primary account runs the work with its own settings, trace and failures", async (t) => {
  const db = new PGlite();
  for (const file of (await readdir("db"))
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await db.exec(await readFile(`db/${file}`, "utf8"));
  const store = globalThis as typeof globalThis & { vokaiPool?: unknown };
  const previousPool = store.vokaiPool;
  store.vokaiPool = {
    query: (text: string, params?: unknown[]) => db.query(text, params),
  };
  t.after(async () => {
    if (previousPool === undefined) delete store.vokaiPool;
    else store.vokaiPool = previousPool;
    await db.close();
  });

  const make = await factories();
  const calls = { antigravity: [] as string[], codex: [] as string[] };
  const codexState: { failure?: string } = {};
  const agy = await serve(
    t,
    make.antigravity(async (_signal, _prompt, preference) => {
      calls.antigravity.push(preference);
      return { data: { entries: [meaning] }, model: "stub-gemini · low" };
    }),
  );
  const codex = await serve(
    t,
    make.codex({
      runTurn: async (
        _signal: AbortSignal,
        _prompt: string,
        preference: string,
      ) => {
        calls.codex.push(preference);
        if (codexState.failure) throw new Error(codexState.failure);
        return { data: { entries: [meaning] } };
      },
    }),
  );
  setEnv(t, {
    DATABASE_URL: "in-memory",
    VOKAI_AGENT_PILOT_ORIGIN: "http://localhost:3000",
    VOKAI_AGENT_PILOT_TOKEN: TOKEN,
    VOKAI_AGENT_PILOT_URL: agy,
    VOKAI_CODEX_PILOT_URL: codex,
  });
  const owner = crypto.randomUUID();
  await db.query(
    `INSERT INTO vokai_agent_pilot (provider, profile_ref, owner_id, name, attached, verified, reasoning_mode, priority)
     VALUES ('antigravity', 'antigravity', $1, 'Antigravity', true, true, 'fast', 10),
            ('codex', 'codex', $1, 'OpenAI Codex', true, true, 'advanced', 20)`,
    [owner],
  );
  assert.equal(await activePilotService(owner), "antigravity");
  await choosePrimaryPilot(owner, "codex");
  assert.equal(await activePilotService(owner), "codex");

  const jobId = crypto.randomUUID();
  const prompt = resolvePromptSpec("meanings");
  const provider = await pilotLanguageModel(owner, {
    jobId,
    operation: "generation",
  });
  assert.equal(provider.id, "codex");
  const value = await runStructured(
    provider,
    meaningsSchema,
    "caller text is never forwarded",
    { candidates: [] },
    new AbortController().signal,
    undefined,
    prompt,
  );
  assert.equal(value.entries[0].gloss, "portable lamp");
  assert.deepEqual(calls, { antigravity: [], codex: ["advanced"] });
  const {
    rows: [execution],
  } = await db.query<Record<string, unknown>>(
    "SELECT provider, outcome, model, prompt_task, prompt_assembled_hash FROM vokai_agent_execution WHERE job_id=$1",
    [jobId],
  );
  assert.equal(execution.provider, "codex");
  assert.equal(execution.outcome, "ok");
  assert.equal(execution.model, null);
  assert.equal(execution.prompt_task, "meanings");
  assert.match(String(execution.prompt_assembled_hash), /^[a-f0-9]{64}$/);

  codexState.failure = "session";
  await assert.rejects(
    runStructured(
      await pilotLanguageModel(owner, { jobId, operation: "generation" }),
      meaningsSchema,
      "",
      { candidates: [] },
      new AbortController().signal,
      undefined,
      prompt,
    ),
    (error: unknown) =>
      error instanceof AgentFailure && error.kind === "session",
  );
  const { rows } = await db.query<{ provider: string; verified: boolean }>(
    "SELECT provider, verified FROM vokai_agent_pilot WHERE owner_id=$1 ORDER BY provider",
    [owner],
  );
  assert.deepEqual(rows, [
    { provider: "antigravity", verified: true },
    { provider: "codex", verified: false },
  ]);
  assert.equal(await activePilotService(owner), "antigravity");
  const fallback = await pilotLanguageModel(owner);
  assert.equal(fallback.id, "antigravity");

  await db.query(
    "UPDATE vokai_agent_pilot SET verified=true WHERE provider='codex'",
  );
  process.env.VOKAI_CODEX_PILOT_URL = "";
  assert.equal(
    await activePilotService(owner),
    "antigravity",
    "a disabled Codex service is never selected",
  );
});
