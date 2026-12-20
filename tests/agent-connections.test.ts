import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { codexModelArgs } from "../deploy/codex/codex.mjs";
import {
  reportedThought,
  verifyAcpSelection,
} from "../deploy/antigravity/acp.mjs";
import { lanternInput } from "../scripts/demo/lantern.ts";
import { AgentFailure } from "../src/domain/agent-runtime.ts";
import {
  chooseRoute,
  PROVIDER_EFFORTS,
  taskForOperation,
  type ConnectionState,
} from "../src/modules/agent-connections/policy.ts";
import {
  claimConnection,
  listConnections,
  refreshPinOnResume,
  reorderConnections,
  resolveRoute,
  saveTaskRoute,
  setPrimary,
  updateConnection,
} from "../src/modules/agent-connections/server.ts";
import { pilotProfiles } from "../src/agents/pilot-service.ts";
import { enqueue } from "../src/storage/decks.ts";
import { setEnv, TOKEN } from "./support/agent-services.ts";

test("Antigravity distinguishes requested effort from model and confirmed ACP level", () => {
  assert.equal(PROVIDER_EFFORTS.antigravity.fast, "low");
  const model = { id: "model", currentValue: "Gemini Helium" };
  const thought = { id: "thought_level", currentValue: "high" };
  assert.equal(reportedThought([model, thought], thought), "high");
  assert.equal(reportedThought([model], thought), undefined);
  assert.equal(reportedThought([model], undefined), undefined);
});

test("explicit models reach Codex and require matching ACP selection before prompting", () => {
  assert.deepEqual(codexModelArgs("gpt-test"), ["--model", "gpt-test"]);
  assert.deepEqual(codexModelArgs(undefined), []);
  assert.throws(() => codexModelArgs("--help"), /invalid/);
  assert.throws(
    () => verifyAcpSelection("a", "b", "low", "low"),
    /unavailable/,
  );
  assert.throws(
    () => verifyAcpSelection("a", "a", undefined, "low"),
    /unavailable/,
  );
  verifyAcpSelection("a", "a", "low", "low");
});
async function migrated(t: test.TestContext, until?: string) {
  const db = new PGlite();
  const files = (await readdir("db")).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files.filter((f) => !until || f < until))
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
  return db;
}

function services(t: test.TestContext, extra = "") {
  setEnv(t, {
    DATABASE_URL: "in-memory",
    VOKAI_AGENT_PILOT_ORIGIN: "http://localhost:3000",
    VOKAI_AGENT_PILOT_TOKEN: TOKEN,
    VOKAI_AGENT_PILOT_URL: "http://127.0.0.1:3812",
    VOKAI_CODEX_PILOT_URL: "http://127.0.0.1:3813",
    VOKAI_CLAUDE_PILOT_URL: "http://127.0.0.1:3814",
    VOKAI_AGENT_PROFILES: extra,
  });
}

async function connect(owner: string, ref: string, provider: string) {
  const row = await claimConnection(owner, ref, provider, ref);
  await import("../src/modules/agent-connections/server.ts").then((m) =>
    m.recordCheck(owner, ref, true, true),
  );
  return row;
}

test("028 keeps existing sessions, assigns identities and resolves duplicate primaries", async (t) => {
  const db = await migrated(t, "028");
  const owner = crypto.randomUUID();
  await db.query(
    `INSERT INTO vokai_agent_pilot (provider, owner_id, name, attached, verified, primary_agent, reasoning_mode)
     VALUES ('antigravity', $1, 'Mi Gemini', true, true, true, 'balanced'),
            ('codex', $1, 'Trabajo', true, false, true, 'advanced')`,
    [owner],
  );
  await db.exec(await readFile("db/028_agent_connections.sql", "utf8"));
  const { rows } = await db.query<Record<string, unknown>>(
    "SELECT provider, profile_ref, name, attached, verified, primary_agent, reasoning_mode, priority, enabled, id FROM vokai_agent_pilot ORDER BY provider",
  );
  assert.equal(rows.length, 2);
  assert.ok(rows.every((row) => typeof row.id === "string"));
  assert.deepEqual(
    rows.map((row) => {
      const rest = { ...row };
      delete rest.id;
      return rest;
    }),
    [
      {
        provider: "antigravity",
        profile_ref: "antigravity",
        name: "Mi Gemini",
        attached: true,
        verified: true,
        primary_agent: true,
        reasoning_mode: "balanced",
        priority: 10,
        enabled: true,
      },
      {
        provider: "codex",
        profile_ref: "codex",
        name: "Trabajo",
        attached: true,
        verified: false,
        primary_agent: false,
        reasoning_mode: "advanced",
        priority: 20,
        enabled: true,
      },
    ],
  );
  await assert.rejects(
    db.query(
      "UPDATE vokai_agent_pilot SET primary_agent=true WHERE provider='codex'",
    ),
    /vokai_agent_pilot_one_primary/,
  );
});

test("profiles stay bound to one owner and extra isolated profiles allow a second connection", async (t) => {
  await migrated(t);
  services(t, "codex-work=codex@http://127.0.0.1:3815,bad=openai@http://x:1");
  assert.deepEqual(
    pilotProfiles().map((item) => item.ref),
    ["antigravity", "codex", "claude", "codex-work"],
  );
  const owner = crypto.randomUUID();
  const other = crypto.randomUUID();
  assert.ok(await connect(owner, "codex", "codex"));
  assert.equal(
    await claimConnection(other, "codex", "codex", "Codex"),
    undefined,
    "another owner cannot take a bound profile",
  );
  assert.ok(await connect(owner, "codex-work", "codex"));
  const rows = await listConnections(owner);
  assert.deepEqual(
    rows.map((row) => [row.profile_ref, row.provider, row.priority]),
    [
      ["codex", "codex", 10],
      ["codex-work", "codex", 20],
    ],
  );
  assert.notEqual(rows[0].id, rows[1].id);
});

test("routing follows task routes, primary and order, and pins jobs without switching", async (t) => {
  await migrated(t);
  services(t);
  const owner = crypto.randomUUID();
  const agy = (await connect(owner, "antigravity", "antigravity"))!;
  const codex = (await connect(owner, "codex", "codex"))!;
  await connect(owner, "claude", "claude");

  assert.equal((await resolveRoute(owner)).reason, "order");
  assert.equal((await resolveRoute(owner)).ref, "antigravity");
  await reorderConnections(owner, ["claude", "codex", "antigravity"]);
  assert.equal((await resolveRoute(owner)).ref, "claude");
  await setPrimary(owner, "codex");
  await setPrimary(owner, "antigravity");
  const primary = await resolveRoute(owner);
  assert.deepEqual([primary.ref, primary.reason], ["antigravity", "primary"]);

  await saveTaskRoute(owner, "reader", codex.id, "advanced");
  const lookup = await resolveRoute(owner, {
    readingId: crypto.randomUUID(),
    operation: "reader_lookup",
  });
  assert.deepEqual(
    [lookup.ref, lookup.mode, lookup.reason],
    ["codex", "advanced", "task"],
  );
  await assert.rejects(
    saveTaskRoute(crypto.randomUUID(), "reader", codex.id, null),
    /foreign key/,
  );

  // The job is pinned to Antigravity when queued.
  const input = lanternInput();
  const jobId = (await enqueue(owner, input))!;
  const operation = "automatic_deck";
  assert.equal(
    (await resolveRoute(owner, { jobId, operation })).ref,
    "antigravity",
  );
  await updateConnection(owner, "antigravity", { mode: "advanced" });
  await setPrimary(owner, "claude");
  const resumed = await resolveRoute(owner, { jobId, operation });
  assert.deepEqual(
    [resumed.ref, resumed.mode, resumed.reason],
    ["antigravity", "fast", "pinned"],
    "a resumed job keeps its connection and mode",
  );

  await updateConnection(owner, "antigravity", { enabled: false });
  await assert.rejects(
    resolveRoute(owner, { jobId, operation }),
    (error: unknown) =>
      error instanceof AgentFailure && error.kind === "session",
  );
  assert.equal((await resolveRoute(owner)).ref, "claude");
  await refreshPinOnResume(owner, jobId);
  const rerouted = await resolveRoute(owner, { jobId, operation });
  assert.deepEqual([rerouted.ref, rerouted.reason], ["claude", "primary"]);
  assert.ok(agy.id);
});

test("concurrent first resolutions return the job's winning persisted pin", async (t) => {
  await migrated(t);
  services(t);
  const owner = crypto.randomUUID();
  const antigravity = (await connect(owner, "antigravity", "antigravity"))!;
  const codex = (await connect(owner, "codex", "codex"))!;
  await saveTaskRoute(owner, "reader", codex.id, "advanced");
  const jobId = (await enqueue(owner, lanternInput()))!;

  const routes = await Promise.all([
    resolveRoute(owner, { jobId, operation: "automatic_deck" }),
    resolveRoute(owner, {
      readingId: crypto.randomUUID(),
      operation: "reader_lookup",
      jobId,
    }),
  ]);
  const pinned = await resolveRoute(owner, {
    jobId,
    operation: "automatic_deck",
  });
  assert.ok(
    routes.every(
      (route) =>
        route.connectionId === pinned.connectionId &&
        route.mode === pinned.mode &&
        route.model === pinned.model,
    ),
  );
  assert.ok([antigravity.id, codex.id].includes(pinned.connectionId));
});

test("policy maps operations to tasks and never picks an unready connection", () => {
  assert.equal(taskForOperation("reader_chapter"), "translation");
  assert.equal(taskForOperation("reader_paragraph"), "translation");
  assert.equal(taskForOperation("reader_lookup"), "reader");
  assert.equal(taskForOperation("reader_deck"), "generation");
  assert.equal(taskForOperation(undefined), "generation");
  const base: ConnectionState = {
    id: "a",
    ref: "codex",
    provider: "codex",
    ready: false,
    primary: true,
    priority: 0,
    mode: "fast",
    model: null,
  };
  assert.deepEqual(chooseRoute([base], [], "generation"), {
    ok: false,
    reason: "no_connection",
  });
  assert.deepEqual(
    chooseRoute([{ ...base, ready: true }], [], "generation", {
      connectionId: "gone",
      mode: "fast",
      model: null,
    }),
    { ok: false, reason: "pinned_unavailable" },
  );
});
