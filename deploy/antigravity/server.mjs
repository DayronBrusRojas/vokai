import { randomUUID, timingSafeEqual } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import { agentProcess, closeAcp, runAcp as defaultRunAcp } from "./acp.mjs";

const registryUrl = existsSync(
  new URL("./prompts/registry.mjs", import.meta.url),
)
  ? new URL("./prompts/registry.mjs", import.meta.url)
  : new URL("../../prompts/registry.mjs", import.meta.url);
const { assembleAuthoritativePrompt, loadPromptTemplates, PROMPT_TASKS } =
  await import(registryUrl.href);

const loginTtl = 5 * 60_000;
const validFailures = new Set([
  "session",
  "quota",
  "timeout",
  "invalid",
  "unavailable",
]);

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

function reply(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(data));
}

async function readJson(req) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 96_000) throw new Error("invalid");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

/**
 * Creates the private pilot HTTP handler. Accepts injectable `runAcp`, `readQuota`,
 * and prompt registry inputs so the full server route can be tested without `agy`
 * or real inference.
 */
export function createPilotHandler({
  token,
  promptsDir = existsSync("/pilot/prompts") ? "/pilot/prompts" : undefined,
  tasks = PROMPT_TASKS,
  templates: providedTemplates,
  runAcp = defaultRunAcp,
  readQuota: providedReadQuota,
  closeTransport = closeAcp,
  spawnAgent = agentProcess,
}) {
  const expectedToken = Buffer.concat([Buffer.from("Bearer "), token]);
  const templates =
    providedTemplates && typeof providedTemplates === "object"
      ? loadPromptTemplates(promptsDir, tasks, providedTemplates)
      : loadPromptTemplates(promptsDir, tasks);

  let attempt;
  let task;
  let backgroundTurn;
  let quota;
  let lastQuotaRequest = 0;

  async function readQuota() {
    if (providedReadQuota) return providedReadQuota();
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
  }

  function viewAttempt() {
    if (!attempt) return null;
    const { id, phase, url, expiresAt } = attempt;
    return { id, phase, url, expiresAt };
  }

  function startLogin() {
    const child = spawnAgent(["--login"]);
    const current = {
      id: randomUUID(),
      phase: "preparing",
      expiresAt: Date.now() + loginTtl,
      child,
    };
    attempt = current;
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
    return viewAttempt();
  }

  return async (req, res) => {
    const authorization = Buffer.from(req.headers.authorization ?? "");
    if (
      authorization.length !== expectedToken.length ||
      !timingSafeEqual(authorization, expectedToken)
    )
      return reply(res, 401, { error: "session" });
    try {
      if (req.method === "GET" && req.url === "/activity")
        return reply(res, 200, { busy: Boolean(task || attempt?.child) });
      if (req.method === "GET" && req.url === "/login")
        return reply(res, 200, viewAttempt());
      if (req.method !== "POST") return reply(res, 404, { error: "invalid" });
      if (req.url === "/quota") return reply(res, 200, await readQuota());
      if (req.url === "/interrupt") {
        task?.abort();
        closeTransport();
        if (attempt?.child) {
          attempt.phase = "cancelled";
          attempt.url = undefined;
          attempt.child.kill("SIGKILL");
        } else {
          attempt = undefined;
        }
        return reply(res, 200, { ok: true });
      }
      if (req.url === "/login/start") {
        if (task || attempt?.child) return reply(res, 409, { error: "busy" });
        closeTransport();
        return reply(res, 202, startLogin());
      }
      if (req.url === "/login/confirm" || req.url === "/login/cancel") {
        const body = await readJson(req);
        if (!attempt?.child || body?.id !== attempt.id)
          return reply(res, 409, { error: "invalid" });
        if (req.url.endsWith("/cancel")) {
          attempt.phase = "cancelled";
          attempt.url = undefined;
          attempt.child.kill("SIGKILL");
        } else {
          if (
            attempt.phase !== "waiting" ||
            typeof body.code !== "string" ||
            !/^[a-zA-Z0-9_/-]{8,512}$/.test(body.code)
          )
            return reply(res, 400, { error: "invalid" });
          attempt.phase = "verifying";
          attempt.url = undefined;
          attempt.child.stdin.end(body.code + "\n");
        }
        return reply(res, 200, viewAttempt());
      }
      if (req.url !== "/check" && req.url !== "/learn")
        return reply(res, 404, { error: "invalid" });
      const isCheck = req.url === "/check";
      const body = isCheck ? undefined : await readJson(req);
      const speculative =
        body?.speculative === true &&
        ["readerSentences", "readerChapter", "combined"].includes(body.kind);
      if (task && backgroundTurn && !speculative) {
        task.abort();
        await backgroundTurn;
      }
      if (task || attempt?.child || res.destroyed)
        return reply(res, 409, { error: "busy" });
      task = new AbortController();
      const current = task;
      let finishBackground;
      if (speculative)
        backgroundTurn = new Promise((resolve) => {
          finishBackground = resolve;
        });
      res.once("close", () => current.abort());
      try {
        let prompt;
        let promptTrace;
        let preference;
        if (!isCheck) {
          preference = ["fast", "balanced", "advanced"].includes(
            body?.preference,
          )
            ? body.preference
            : "fast";
          const requestedVersion =
            typeof body?.promptVersion === "string"
              ? body.promptVersion
              : undefined;
          if (
            body?.promptVersion !== undefined &&
            typeof body.promptVersion !== "string"
          )
            return reply(res, 400, { error: "invalid" });
          const requestedTemplateHash =
            typeof body?.templateHash === "string"
              ? body.templateHash
              : undefined;
          if (
            body?.templateHash !== undefined &&
            typeof body.templateHash !== "string"
          )
            return reply(res, 400, { error: "invalid" });
          const input = JSON.stringify(body?.data);
          if (!input || input.length > 45_000)
            return reply(res, 400, { error: "invalid" });
          const assembled = assembleAuthoritativePrompt({
            taskId: body?.kind,
            requestedVersion,
            requestedTemplateHash,
            outputSchema: body?.outputSchema,
            serializedInput: input,
            tasks,
            templates,
            promptsDir,
          });
          if (!assembled.ok)
            return reply(res, 400, {
              error: "invalid",
              reason: assembled.reason,
              ...(assembled.expectedVersion
                ? { expectedVersion: assembled.expectedVersion }
                : {}),
            });
          prompt = assembled.prompt;
          promptTrace = assembled.trace;
        }
        const data = await runAcp(
          AbortSignal.any([
            current.signal,
            AbortSignal.timeout(isCheck ? 15_000 : 165_000),
          ]),
          prompt,
          preference,
        );
        return reply(
          res,
          200,
          isCheck ? { connected: true } : { ...data, prompt: promptTrace },
        );
      } finally {
        task = undefined;
        if (finishBackground) {
          backgroundTurn = undefined;
          finishBackground();
        }
      }
    } catch (error) {
      if (res.destroyed) return;
      const kind = validFailures.has(error.message) ? error.message : "invalid";
      const status =
        kind === "session"
          ? 401
          : kind === "quota"
            ? 429
            : kind === "timeout"
              ? 504
              : kind === "unavailable"
                ? 503
                : 422;
      reply(res, status, { error: kind });
    }
  };
}

const isDirectRun =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectRun) {
  const token = Buffer.from(process.env.VOKAI_AGENT_PILOT_TOKEN ?? "");
  if (token.length === 0) process.exit(0);
  if (token.length < 32) throw new Error("Missing pilot service token");
  applyPilotSettings();
  const server = createServer(createPilotHandler({ token }));
  server.requestTimeout = 20_000;
  server.listen(3812, "0.0.0.0");
}
