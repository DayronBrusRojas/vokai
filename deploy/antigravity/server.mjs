import { readCatalog } from "../shared/catalog.mjs";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import { createAgentHandler } from "../shared/pilot-handler.mjs";
import { agentProcess, closeAcp, runAcp as defaultRunAcp } from "./acp.mjs";

const loginTtl = 5 * 60_000;

function applyPilotSettings() {
  // Docker volumes may contain an older profile. Apply the pilot's tool and
  // credit policy without moving or rewriting the provider's session data.
  const settingsDirectory = "/home/node/.gemini/antigravity-cli";
  const settingsPath = settingsDirectory + "/settings.json";
  const pilotPolicy = JSON.parse(readFileSync("/pilot/settings.json", "utf8"));
  let settings = {};
  try {
    settings = JSON.parse(readFileSync(settingsPath, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw new Error("Invalid pilot settings");
  }
  const settingsUpdate = { ...settings, ...pilotPolicy };
  if (JSON.stringify(settings) !== JSON.stringify(settingsUpdate)) {
    mkdirSync(settingsDirectory, { recursive: true, mode: 0o700 });
    const draft = settingsDirectory + "/vokai-settings-" + randomUUID();
    writeFileSync(draft, JSON.stringify(settingsUpdate), {
      mode: 0o600,
      flag: "wx",
    });
    renameSync(draft, settingsPath);
  }
}

/** Reads `agy usage --json` at most every five minutes. */
function quotaReader(spawnAgent) {
  let quota;
  let lastQuotaRequest = 0;
  return async function readQuota() {
    if (Date.now() - lastQuotaRequest < 5 * 60_000)
      return quota ?? { groups: [] };
    lastQuotaRequest = Date.now();
    const child = spawnAgent(["usage", "--json"], false);
    const done = once(child, "close");
    const timer = setTimeout(() => child.kill("SIGKILL"), 10000);
    child.stdin.end();
    child.stderr.resume();
    let output = "";
    child.stdout.on("data", (chunk) => {
      output += chunk;
      if (output.length > 96000) child.kill("SIGKILL");
    });
    try {
      const [code] = await done;
      if (code !== 0) return quota ?? { groups: [] };
      const result = JSON.parse(output);
      if (result.status !== "SUCCESS" || result.command?.name !== "usage")
        return quota ?? { groups: [] };
      const groups = (result.command.data?.groups ?? [])
        .slice(0, 20)
        .map(({ name, buckets }) => ({
          name: String(name ?? "").slice(0, 100),
          buckets: (buckets ?? []).slice(0, 10).map((bucket) => ({
            window: String(bucket.window ?? "").slice(0, 32),
            remaining:
              typeof bucket.remaining_fraction === "number" &&
              bucket.remaining_fraction >= 0 &&
              bucket.remaining_fraction <= 1
                ? bucket.remaining_fraction
                : null,
            resetsAt: Number.isFinite(Date.parse(bucket.reset_time))
              ? new Date(bucket.reset_time).toISOString()
              : null,
          })),
        }));
      quota = { checkedAt: new Date().toISOString(), groups };
      return quota;
    } finally {
      clearTimeout(timer);
    }
  };
}

/** Starts `agy acp --login`: Google consent link, then a one-time code on stdin. */
function googleLogin(spawnAgent) {
  const child = spawnAgent(["--login"]);
  const current = {
    id: randomUUID(),
    phase: "preparing",
    expiresAt: Date.now() + loginTtl,
    child,
  };
  const timer = setTimeout(() => {
    current.phase = "expired";
    current.url = undefined;
    child.kill("SIGKILL");
  }, loginTtl);
  const readers = [child.stdout, child.stderr].map((input) =>
    createInterface({ input }),
  );
  for (const reader of readers) {
    reader.on("line", (line) => {
      if (current.phase !== "preparing") return;
      const url = line.match(
        /https:\/\/accounts\.google\.com\/o\/oauth2\/(?:v2\/)?auth\?[^\s\x1b]+/,
      )?.[0];
      if (!url || url.length > 4096) return;
      current.phase = "waiting";
      current.url = url;
    });
  }
  child.stdin.on("error", () => child.kill("SIGKILL"));
  child.on("error", () => {
    current.phase = "failed";
  });
  child.on("close", (code) => {
    clearTimeout(timer);
    for (const reader of readers) reader.close();
    current.child = undefined;
    current.url = undefined;
    if (["cancelled", "expired"].includes(current.phase)) return;
    current.phase =
      code === 0 && ["verifying", "preparing"].includes(current.phase)
        ? "connected"
        : "failed";
  });
  return current;
}

/**
 * Creates the private Antigravity pilot handler. Accepts injectable `runAcp`,
 * `readQuota`, and prompt registry inputs so the full server route can be
 * tested without `agy` or real inference.
 */
export function createPilotHandler({
  runAcp = defaultRunAcp,
  readQuota,
  closeTransport = closeAcp,
  spawnAgent = agentProcess,
  ...options
}) {
  return createAgentHandler({
    readModels: async () => {
      const catalog = await readCatalog("antigravity", spawnAgent([]));
      return (
        catalog.options
          .find((o) => o.category === "model")
          ?.options.map((m) => m.id) ?? []
      );
    },
    ...options,
    runTurn: runAcp,
    readQuota: readQuota ?? quotaReader(spawnAgent),
    closeTransport,
    startLogin: () => googleLogin(spawnAgent),
    confirmLogin: (attempt, code) => attempt.child.stdin.end(code + "\n"),
  });
}

/** Version printed by the installed CLI, for example `1.6.0`. */
async function agyVersion() {
  const child = agentProcess(["--version"], false);
  let stdout = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.resume();
  child.stdin.end();
  await once(child, "close").catch(() => undefined);
  return stdout.match(/\d+\.\d+\.\d+/)?.[0];
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectRun) {
  const token = Buffer.from(process.env.VOKAI_AGENT_PILOT_TOKEN ?? "");
  if (token.length === 0) process.exit(0);
  if (token.length < 32) throw new Error("Missing pilot service token");
  applyPilotSettings();
  const server = createServer(
    createPilotHandler({
      token,
      harness: { name: "antigravity-acp", version: await agyVersion() },
    }),
  );
  server.requestTimeout = 20_000;
  server.listen(3812, "0.0.0.0");
}
