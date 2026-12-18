import { randomUUID, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { createInterface } from "node:readline";
import {
  applyCodexPolicy,
  codexProcess,
  loginStatus,
  readDeviceLine,
  runCodex,
} from "./codex.mjs";
import { learningPromptBuilder } from "./learning-prompt.mjs";

const token = Buffer.from(process.env.VOKAI_AGENT_PILOT_TOKEN ?? "");
if (token.length === 0) process.exit(0);
if (token.length < 32) throw new Error("Missing pilot service token");
applyCodexPolicy();

// Codex device codes expire after 15 minutes.
const loginTtl = 15 * 60_000;
const learningPrompt = learningPromptBuilder("/pilot/prompts");
const validFailures = new Set([
  "session",
  "quota",
  "timeout",
  "invalid",
  "unavailable",
]);
let attempt;
let task;
let backgroundTurn;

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

function viewAttempt() {
  if (!attempt) return null;
  const { id, phase, url, code, expiresAt } = attempt;
  return { id, phase, url, code, expiresAt };
}

function endAttempt(current, phase) {
  current.phase = phase;
  current.url = undefined;
  current.code = undefined;
  current.child?.kill("SIGKILL");
}

function startLogin() {
  const child = codexProcess(["login", "--device-auth"]);
  const current = {
    id: randomUUID(),
    phase: "preparing",
    expiresAt: Date.now() + loginTtl,
    child,
  };
  attempt = current;
  const timer = setTimeout(() => endAttempt(current, "expired"), loginTtl);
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
  return viewAttempt();
}

const server = createServer(async (req, res) => {
  const authorization = Buffer.from(req.headers.authorization ?? "");
  const expected = Buffer.concat([Buffer.from("Bearer "), token]);
  if (
    authorization.length !== expected.length ||
    !timingSafeEqual(authorization, expected)
  )
    return reply(res, 401, { error: "session" });
  try {
    if (req.method === "GET" && req.url === "/activity")
      return reply(res, 200, { busy: Boolean(task || attempt?.child) });
    if (req.method === "GET" && req.url === "/login")
      return reply(res, 200, viewAttempt());
    if (req.method !== "POST") return reply(res, 404, { error: "invalid" });
    if (req.url === "/interrupt") {
      task?.abort();
      if (attempt?.child) endAttempt(attempt, "cancelled");
      else attempt = undefined;
      return reply(res, 200, { ok: true });
    }
    if (req.url === "/login/start") {
      if (task || attempt?.child) return reply(res, 409, { error: "busy" });
      return reply(res, 202, startLogin());
    }
    if (req.url === "/login/cancel") {
      const body = await readJson(req);
      if (!attempt?.child || body?.id !== attempt.id)
        return reply(res, 409, { error: "invalid" });
      endAttempt(attempt, "cancelled");
      return reply(res, 200, viewAttempt());
    }
    if (req.url !== "/check" && req.url !== "/learn")
      return reply(res, 404, { error: "invalid" });
    const isCheck = req.url === "/check";
    if (isCheck) {
      if (task || attempt?.child) return reply(res, 409, { error: "busy" });
      return (await loginStatus())
        ? reply(res, 200, { connected: true })
        : reply(res, 401, { error: "session" });
    }
    const body = await readJson(req);
    const speculative =
      body?.speculative === true &&
      ["readerSentences", "readerChapter", "combined"].includes(body.kind);
    if (task && backgroundTurn && !speculative) {
      task.abort();
      await backgroundTurn;
    }
    if (task || attempt?.child || res.destroyed)
      return reply(res, 409, { error: "busy" });
    const preference = ["fast", "balanced", "advanced"].includes(
      body?.preference,
    )
      ? body.preference
      : "fast";
    const prompt = learningPrompt(body);
    if (!prompt) return reply(res, 400, { error: "invalid" });
    task = new AbortController();
    const current = task;
    let finishBackground;
    if (speculative)
      backgroundTurn = new Promise((resolve) => {
        finishBackground = resolve;
      });
    res.once("close", () => current.abort());
    try {
      const data = await runCodex(
        AbortSignal.any([current.signal, AbortSignal.timeout(165_000)]),
        prompt,
        preference,
      );
      return reply(res, 200, data);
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
    reply(res, kind === "session" ? 401 : kind === "quota" ? 429 : 422, {
      error: kind,
    });
  }
});
server.requestTimeout = 20_000;
server.listen(3813, "0.0.0.0");
