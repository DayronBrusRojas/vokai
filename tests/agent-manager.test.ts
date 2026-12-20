import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import {
  agentActionSchema,
  agentsView,
  ConnectionError,
  runAgentAction,
} from "../src/modules/agent-connections/server.ts";
import { factories, serve, setEnv, TOKEN } from "./support/agent-services.ts";

async function setup(t: test.TestContext) {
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
  const state = { claudeSession: false };
  const claude = await serve(
    t,
    make.claude({
      readModels: async () => ["opus"],
      runTurn: async () => ({ data: { entries: [] } }),
      checkSession: async () => {
        if (!state.claudeSession) throw new Error("session");
      },
    }),
  );
  const codex = await serve(
    t,
    make.codex({
      readModels: async () => ["gpt-test", "--help", "gpt-test", null],
      runTurn: async () => ({ data: { entries: [] } }),
      checkSession: async () => {},
    }),
  );
  setEnv(t, {
    DATABASE_URL: "in-memory",
    VOKAI_AGENT_PILOT_ORIGIN: "http://localhost:3000",
    VOKAI_AGENT_PILOT_TOKEN: TOKEN,
    // Antigravity is configured but nothing listens there.
    VOKAI_AGENT_PILOT_URL: "http://127.0.0.1:1",
    VOKAI_CODEX_PILOT_URL: codex,
    VOKAI_CLAUDE_PILOT_URL: claude,
    VOKAI_AGENT_PROFILES: null,
  });
  return { db, state };
}

const act = (owner: string, value: unknown) =>
  runAgentAction(owner, agentActionSchema.parse(value));

test("the manager connects Codex, refuses Claude until the operator signs in and isolates owners", async (t) => {
  const { state } = await setup(t);
  const owner = crypto.randomUUID();
  await act(owner, { action: "connect", ref: "codex" });
  await assert.rejects(
    act(owner, { action: "connect", ref: "claude" }),
    (error: unknown) =>
      error instanceof ConnectionError &&
      /claude auth login/.test(error.message),
  );
  state.claudeSession = true;
  await act(owner, { action: "connect", ref: "claude" });
  await act(owner, { action: "primary", ref: "claude" });

  const view = await agentsView(owner);
  assert.equal(view.enabled, true);
  assert.deepEqual(
    view.connections
      .filter((c) => c.attached)
      .map((c) => [c.ref, c.loginKind, c.primary]),
    [
      ["codex", "device", false],
      ["claude", "operator", true],
    ],
  );
  assert.deepEqual(
    view.available.map((item) => item.ref),
    ["antigravity"],
  );
  assert.equal(view.active?.ref, "claude");
  assert.equal(view.active?.reason, "primary");

  // Another owner sees neither profile and cannot act on them.
  const other = crypto.randomUUID();
  const theirs = await agentsView(other);
  assert.deepEqual(
    theirs.available.map((item) => item.ref),
    ["antigravity"],
  );
  await assert.rejects(
    act(other, { action: "rename", ref: "codex", name: "Mío" }),
    (error: unknown) =>
      error instanceof ConnectionError && error.status === 403,
  );
  await assert.rejects(
    act(other, {
      action: "route",
      task: "reader",
      connection: "codex",
      mode: null,
    }),
    ConnectionError,
  );
});

test("manager actions change routing settings and report unknown quota honestly", async (t) => {
  const { db, state } = await setup(t);
  state.claudeSession = true;
  const owner = crypto.randomUUID();
  await act(owner, { action: "connect", ref: "codex" });
  await act(owner, { action: "connect", ref: "claude" });

  assert.deepEqual(await act(owner, { action: "models", ref: "codex" }), {
    models: ["gpt-test"],
  });
  await act(owner, { action: "model", ref: "codex", model: "gpt-test" });
  assert.equal(
    (await agentsView(owner)).connections.find((c) => c.ref === "codex")?.model,
    "gpt-test",
  );
  await act(owner, { action: "model", ref: "codex", model: null });
  await act(owner, { action: "model", ref: "claude", model: "opus" });
  await assert.rejects(
    act(owner, { action: "model", ref: "codex", model: "gpt-x" }),
    (error: unknown) =>
      error instanceof ConnectionError && error.status === 400,
  );
  await assert.rejects(
    act(owner, { action: "quota", ref: "codex" }),
    /no informa el uso restante/,
  );
  await act(owner, { action: "order", refs: ["claude", "codex"] });
  await act(owner, {
    action: "route",
    task: "reader",
    connection: "codex",
    mode: "advanced",
  });
  await act(owner, { action: "enabled", ref: "claude", enabled: false });

  const view = await agentsView(owner);
  assert.equal(view.active?.ref, "codex", "a disabled connection is skipped");
  assert.equal(view.reader?.reason, "task");
  assert.equal(view.reader?.mode, "advanced");
  const claude = view.connections.find((c) => c.ref === "claude")!;
  assert.deepEqual(
    [claude.model, claude.enabled, claude.quotaSupported],
    ["opus", false, false],
  );

  await act(owner, { action: "disconnect", ref: "codex" });
  const { rows } = await db.query<{ attached: boolean; verified: boolean }>(
    "SELECT attached, verified FROM vokai_agent_pilot WHERE profile_ref='codex'",
  );
  assert.deepEqual(rows, [{ attached: false, verified: false }]);
  assert.equal((await agentsView(owner)).reader, null);
});

test("an unreachable service is reported on its own connection", async (t) => {
  const { db } = await setup(t);
  const owner = crypto.randomUUID();
  await db.query(
    `INSERT INTO vokai_agent_pilot (provider, profile_ref, owner_id, name, attached, verified)
     VALUES ('antigravity', 'antigravity', $1, 'Antigravity', true, true)`,
    [owner],
  );
  await act(owner, { action: "connect", ref: "codex" });
  const view = await agentsView(owner);
  const agy = view.connections.find((c) => c.ref === "antigravity")!;
  const codex = view.connections.find((c) => c.ref === "codex")!;
  assert.equal(agy.serviceError, true);
  assert.equal(codex.serviceError, false);
  assert.equal(codex.verified, true);
});
