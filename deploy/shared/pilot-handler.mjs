import { timingSafeEqual } from "node:crypto";
import {
  assembleAuthoritativePrompt,
  loadPromptTemplates,
  MINING_EVAL_TASKS,
  PROMPT_TASKS,
} from "../../prompts/registry.mjs";

// The container mirrors the repository layout under /pilot, so this resolves
// to the same versioned templates in tests and in every agent service.
const defaultPromptsDir = new URL("../../prompts/", import.meta.url);
const validFailures = new Set([
  "session",
  "quota",
  "timeout",
  "invalid",
  "unavailable",
]);
const failureStatus = {
  session: 401,
  quota: 429,
  timeout: 504,
  unavailable: 503,
};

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
 * Builds the private HTTP handler shared by every agent service. The provider
 * adapter supplies how a turn runs, how a session is checked and how sign-in
 * starts; prompt assembly, hash validation, locking and error mapping are
 * common so Antigravity and Codex execute the same authoritative prompts.
 */
export function createAgentHandler({
  token,
  promptsDir = defaultPromptsDir,
  tasks = process.env.VOKAI_EVAL_MINING_V3 === "1"
    ? MINING_EVAL_TASKS
    : PROMPT_TASKS,
  templates: providedTemplates,
  runTurn,
  checkSession = (signal) => runTurn(signal, undefined, undefined),
  startLogin,
  confirmLogin,
  readQuota,
  readModels = undefined,
  closeTransport = () => {},
  harness,
}) {
  const expectedToken = Buffer.concat([Buffer.from("Bearer "), token]);
  const templates =
    providedTemplates && typeof providedTemplates === "object"
      ? loadPromptTemplates(promptsDir, tasks, providedTemplates)
      : loadPromptTemplates(promptsDir, tasks);

  let attempt;
  let task;
  let backgroundTurn;

  function viewAttempt() {
    if (!attempt) return null;
    const { id, phase, url, code, expiresAt } = attempt;
    return { id, phase, url, code, expiresAt };
  }

  function endAttempt(phase) {
    attempt.phase = phase;
    attempt.url = undefined;
    attempt.code = undefined;
    attempt.child?.kill("SIGKILL");
  }

  async function login(req, res) {
    if (req.url === "/login/start") {
      // Some providers are signed in by the operator, never through Vokai.
      if (!startLogin) return reply(res, 404, { error: "invalid" });
      if (task || attempt?.child) return reply(res, 409, { error: "busy" });
      closeTransport();
      attempt = startLogin();
      return reply(res, 202, viewAttempt());
    }
    if (req.url === "/login/confirm" && !confirmLogin)
      return reply(res, 404, { error: "invalid" });
    const body = await readJson(req);
    if (!attempt?.child || body?.id !== attempt.id)
      return reply(res, 409, { error: "invalid" });
    if (req.url === "/login/cancel") endAttempt("cancelled");
    else {
      if (
        attempt.phase !== "waiting" ||
        typeof body.code !== "string" ||
        !/^[a-zA-Z0-9_/-]{8,512}$/.test(body.code)
      )
        return reply(res, 400, { error: "invalid" });
      attempt.phase = "verifying";
      attempt.url = undefined;
      confirmLogin(attempt, body.code);
    }
    return reply(res, 200, viewAttempt());
  }

  function assemble(body) {
    const preference = ["fast", "balanced", "advanced"].includes(
      body?.preference,
    )
      ? body.preference
      : "fast";
    for (const key of ["promptVersion", "templateHash"])
      if (body?.[key] !== undefined && typeof body[key] !== "string")
        return { error: { error: "invalid" } };
    const input = JSON.stringify(body?.data);
    if (!input || input.length > 45_000) return { error: { error: "invalid" } };
    const assembled = assembleAuthoritativePrompt({
      taskId: body?.kind,
      requestedVersion: body?.promptVersion,
      requestedTemplateHash: body?.templateHash,
      outputSchema: body?.outputSchema,
      serializedInput: input,
      tasks,
      templates,
      promptsDir,
    });
    if (!assembled.ok)
      return {
        error: {
          error: "invalid",
          reason: assembled.reason,
          ...(assembled.expectedVersion
            ? { expectedVersion: assembled.expectedVersion }
            : {}),
        },
      };
    // Only a short model alias is forwarded; each adapter decides whether it
    // supports choosing one.
    const model =
      typeof body?.model === "string" &&
      /^[a-z0-9][a-z0-9.:-]{0,63}$/.test(body.model)
        ? body.model
        : undefined;
    if (body?.model != null && !model)
      return { error: { error: "invalid", reason: "invalid_model" } };
    return {
      prompt: assembled.prompt,
      trace: assembled.trace,
      preference,
      model,
    };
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
      if (req.url === "/quota")
        return readQuota
          ? reply(res, 200, await readQuota())
          : reply(res, 404, { error: "invalid" });
      if (req.url === "/interrupt") {
        task?.abort();
        closeTransport();
        if (attempt?.child) endAttempt("cancelled");
        else attempt = undefined;
        return reply(res, 200, { ok: true });
      }
      if (req.url?.startsWith("/login/")) return await login(req, res);
      const catalog = req.url === "/models" && readModels;
      if (!catalog && req.url !== "/check" && req.url !== "/learn")
        return reply(res, 404, { error: "invalid" });
      const isCheck = req.url === "/check" || catalog;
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
      const request = isCheck ? undefined : assemble(body);
      if (request?.error) return reply(res, 400, request.error);
      task = new AbortController();
      const current = task;
      let finishBackground;
      if (speculative)
        backgroundTurn = new Promise((resolve) => {
          finishBackground = resolve;
        });
      res.once("close", () => current.abort());
      try {
        const signal = AbortSignal.any([
          current.signal,
          AbortSignal.timeout(isCheck ? 15_000 : 165_000),
        ]);
        if (isCheck) {
          if (catalog)
            return reply(res, 200, { models: await readModels(signal) });
          await checkSession(signal);
          return reply(res, 200, { connected: true });
        }
        const data = await runTurn(signal, request.prompt, request.preference, {
          model: request.model,
        });
        return reply(res, 200, {
          ...data,
          ...(harness?.name ? { harness } : {}),
          prompt: request.trace,
        });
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
      reply(res, failureStatus[kind] ?? 422, { error: kind });
    }
  };
}
