import { readCatalog } from "../shared/catalog.mjs";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import { createAgentHandler } from "../shared/pilot-handler.mjs";
import {
  applyCodexPolicy,
  checkSession as defaultCheckSession,
  codexProcess,
  readDeviceLine,
  runCodex,
} from "./codex.mjs";

// Codex device codes expire after 15 minutes.
const loginTtl = 15 * 60_000;

/**
 * Starts `codex login --device-auth`. The CLI prints OpenAI's verification page
 * and a one-time code, then polls OpenAI until the person authorizes it.
 */
function deviceLogin(spawn) {
  const child = spawn(["login", "--device-auth"]);
  const current = {
    id: randomUUID(),
    phase: "preparing",
    expiresAt: Date.now() + loginTtl,
    child,
  };
  const timer = setTimeout(() => {
    current.phase = "expired";
    current.url = undefined;
    current.code = undefined;
    child.kill("SIGKILL");
  }, loginTtl);
  const device = {};
  const readers = [child.stdout, child.stderr].map((input) =>
    createInterface({ input }),
  );
  for (const reader of readers) {
    reader.on("line", (line) => {
      if (current.phase !== "preparing" || !readDeviceLine(line, device))
        return;
      current.phase = "waiting";
      current.url = device.url;
      current.code = device.code;
    });
  }
  child.stdin.end();
  child.on("error", () => {
    current.phase = "failed";
  });
  child.on("close", (code) => {
    clearTimeout(timer);
    for (const reader of readers) reader.close();
    current.child = undefined;
    current.url = undefined;
    current.code = undefined;
    if (["cancelled", "expired"].includes(current.phase)) return;
    current.phase =
      code === 0 && current.phase === "waiting" ? "connected" : "failed";
  });
  return current;
}

/**
 * Creates the private Codex handler on the shared agent route. Accepts
 * injectable `runTurn`, `checkSession` and `spawn` so tests run without the
 * CLI or real inference. Codex reports no remaining quota, so `/quota` is absent.
 */
export function createCodexHandler({
  runTurn = runCodex,
  checkSession = defaultCheckSession,
  spawn = codexProcess,
  ...options
}) {
  return createAgentHandler({
    readModels: async () => {
      const catalog = await readCatalog("codex", spawn(["app-server"]));
      return catalog.models
        .filter((m) =>
          ["low", "medium", "high"].every((level) => m.efforts.includes(level)),
        )
        .map((m) => m.model ?? m.id);
    },
    harness: {
      name: "codex-cli",
      version: process.env.CODEX_VERSION || undefined,
    },
    ...options,
    runTurn,
    checkSession,
    startLogin: () => deviceLogin(spawn),
  });
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectRun) {
  const token = Buffer.from(process.env.VOKAI_AGENT_PILOT_TOKEN ?? "");
  if (token.length === 0) process.exit(0);
  if (token.length < 32) throw new Error("Missing pilot service token");
  applyCodexPolicy();
  const server = createServer(createCodexHandler({ token }));
  server.requestTimeout = 20_000;
  server.listen(3813, "0.0.0.0");
}
