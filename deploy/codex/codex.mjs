import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";

export const codexHome = "/home/node/.codex";

// Vokai owns this isolated profile. The session stays in auth.json inside the
// Docker volume; the policy keeps every learning turn text-only.
const policy = `cli_auth_credentials_store = "file"
approval_policy = "never"
sandbox_mode = "read-only"
web_search = "disabled"
check_for_update_on_startup = false

[features]
shell_tool = false
image_generation = false
browser_use = false
computer_use = false
apps = false
plugins = false
multi_agent = false
hooks = false
memories = false
`;

export function applyCodexPolicy(home = codexHome) {
  const path = home + "/config.toml";
  let current = "";
  try {
    current = readFileSync(path, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw new Error("Invalid Codex settings");
  }
  if (current === policy) return;
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const draft = home + "/vokai-config-" + randomUUID();
  writeFileSync(draft, policy, { mode: 0o600, flag: "wx" });
  renameSync(draft, path);
}

export function codexProcess(args) {
  return spawn("codex", args, {
    cwd: "/workspace",
    env: {
      HOME: "/home/node",
      CODEX_HOME: codexHome,
      PATH: process.env.PATH,
      TMPDIR: "/tmp",
      NO_COLOR: "1",
    },
    stdio: ["pipe", "pipe", "pipe"],
  });
}

export function classifyFailure(text) {
  if (/usage limit|rate.?limit|quota|\b429\b/i.test(text)) return "quota";
  if (
    /not logged in|unauthori[sz]ed|\b401\b|log ?in again|sign in again|refresh.?token|token (?:is )?(?:expired|revoked|invalid)/i.test(
      text,
    )
  )
    return "session";
  return "unavailable";
}

/** Reads the official device-code prompt: verification page and one-time code. */
export function readDeviceLine(line, state) {
  const text = line.replace(/\x1b\[[0-9;]*m/g, "").trim();
  const url = text.match(
    /^https:\/\/auth\.openai\.com\/codex\/device\S*$/,
  )?.[0];
  if (url && url.length <= 512) state.url = url;
  const code = text.match(/^[A-Z0-9]{3,8}(?:-[A-Z0-9]{3,8}){1,3}$/)?.[0];
  if (code && state.url) state.code ??= code;
  return Boolean(state.url && state.code);
}

const count = (value) =>
  Number.isInteger(value) && value >= 0 ? value : undefined;

/** Keeps only non-negative integer counters reported by the CLI. */
export function readUsage(raw) {
  const inputTokens = count(raw?.input_tokens);
  const outputTokens = count(raw?.output_tokens);
  return {
    inputTokens,
    outputTokens,
    cachedInputTokens: count(raw?.cached_input_tokens),
    cacheWriteInputTokens: count(raw?.cache_write_input_tokens),
    reasoningOutputTokens: count(raw?.reasoning_output_tokens),
    totalTokens:
      inputTokens !== undefined && outputTokens !== undefined
        ? inputTokens + outputTokens
        : undefined,
  };
}

/**
 * Follows `codex exec --json` events. Any tool or command item ends the turn:
 * Vokai tasks are answered from the supplied data only.
 */
export function turnReader() {
  let message;
  let failure;
  let usage;
  return {
    push(line) {
      if (line.length > 256_000) return (failure ??= "invalid");
      let event;
      try {
        event = JSON.parse(line);
      } catch {
        return failure;
      }
      const item = event?.item;
      if (typeof event?.type === "string" && event.type.startsWith("item.")) {
        if (item?.type === "agent_message") {
          if (event.type === "item.completed")
            message = String(item.text ?? "");
        } else if (!["reasoning", "error", "todo_list"].includes(item?.type))
          failure ??= "unavailable";
      }
      // `turn.completed` carries the token counts Codex reports, if any.
      if (event?.type === "turn.completed" && event.usage)
        usage = readUsage(event.usage);
      if (event?.type === "turn.failed" || event?.type === "error")
        failure ??= classifyFailure(JSON.stringify(event));
      if ((message?.length ?? 0) > 70_000) failure ??= "invalid";
      return failure;
    },
    usage: () => usage,
    result() {
      if (failure) throw new Error(failure);
      try {
        return JSON.parse(
          (message ?? "")
            .trim()
            .replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/g, ""),
        );
      } catch {
        throw new Error("invalid");
      }
    },
  };
}

const efforts = { fast: "low", balanced: "medium", advanced: "high" };

export function codexModelArgs(model) {
  if (model == null) return [];
  if (typeof model !== "string" || !/^[a-z0-9][a-z0-9.:-]{0,63}$/.test(model))
    throw Error("invalid");
  return ["--model", model];
}
export async function runCodex(
  signal,
  prompt,
  preference = "fast",
  { model } = {},
) {
  signal.throwIfAborted();
  const effort = efforts[preference] ?? "low";
  const child = codexProcess([
    "exec",
    "--json",
    ...codexModelArgs(model),
    "--ephemeral",
    "--strict-config",
    "--skip-git-repo-check",
    "--ignore-rules",
    "--sandbox",
    "read-only",
    "--color",
    "never",
    "-c",
    `model_reasoning_effort="${effort}"`,
    "-C",
    "/workspace",
    "-",
  ]);
  const reader = turnReader();
  let failure;
  let stderr = "";
  const stop = (kind) => {
    failure ??= kind;
    child.kill("SIGKILL");
  };
  const abort = () => stop("timeout");
  signal.addEventListener("abort", abort, { once: true });
  const lines = createInterface({ input: child.stdout });
  lines.on("line", (line) => {
    const kind = reader.push(line);
    if (kind) stop(kind);
  });
  child.stderr.on("data", (chunk) => {
    if (stderr.length < 8_000) stderr += chunk;
  });
  child.stdin.on("error", () => stop("unavailable"));
  child.stdin.end(prompt);
  try {
    const [code] = await once(child, "close");
    if (failure) throw new Error(failure);
    if (code !== 0) throw new Error(classifyFailure(stderr));
    // `codex exec --json` does not report the model, so none is claimed.
    const usage = reader.usage();
    return {
      data: reader.result(),
      transmittedModel: model,
      transmittedEffort: effort,
      ...(usage ? { usage } : {}),
    };
  } catch (error) {
    throw new Error(
      ["session", "quota", "timeout", "invalid"].includes(error.message)
        ? error.message
        : "unavailable",
    );
  } finally {
    signal.removeEventListener("abort", abort);
    lines.close();
  }
}

/** Resolves when the CLI has a stored session; throws "session" otherwise. */
export async function checkSession(signal) {
  signal.throwIfAborted();
  const child = codexProcess(["login", "status"]);
  const stop = () => child.kill("SIGKILL");
  signal.addEventListener("abort", stop, { once: true });
  child.stdin.end();
  child.stdout.resume();
  child.stderr.resume();
  let code;
  try {
    [code] = await once(child, "close");
  } catch {
    throw new Error("unavailable");
  } finally {
    signal.removeEventListener("abort", stop);
  }
  if (signal.aborted) throw new Error("timeout");
  if (code !== 0) throw new Error("session");
}
