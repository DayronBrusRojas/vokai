import { spawn } from "node:child_process";
import { once } from "node:events";

export const claudeHome = "/home/node/.claude";

/**
 * Child environment built from scratch: no inherited API keys, cloud
 * credentials or proxy settings can reach the CLI, so a missing subscription
 * session fails instead of falling back to metered API billing.
 */
export function claudeProcess(args, home = claudeHome) {
  return spawn("claude", args, {
    cwd: "/workspace",
    env: {
      HOME: "/home/node",
      CLAUDE_CONFIG_DIR: home,
      PATH: process.env.PATH,
      TMPDIR: "/tmp",
      NO_COLOR: "1",
      DISABLE_AUTOUPDATER: "1",
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
    },
    stdio: ["pipe", "pipe", "pipe"],
  });
}

export function classifyFailure(text) {
  if (/usage limit|rate.?limit|quota|\b429\b|limit reached/i.test(text))
    return "quota";
  if (
    /not logged in|log ?in|\/login|unauthori[sz]ed|\b401\b|oauth token|token (?:has )?expired|invalid api key|credit balance/i.test(
      text,
    )
  )
    return "session";
  if (/overloaded|\b529\b|\b5\d\d\b/i.test(text)) return "unavailable";
  return "unavailable";
}

// Learning turns are text only: every built-in tool, MCP server, slash
// command, hook and saved session is off. Effort follows the Vokai mode.
const efforts = { fast: "low", balanced: "medium", advanced: "high" };

export function turnArgs(preference = "fast", model) {
  return [
    "-p",
    "--output-format",
    "json",
    "--tools",
    "",
    "--strict-mcp-config",
    "--disable-slash-commands",
    "--safe-mode",
    "--no-session-persistence",
    "--permission-mode",
    "dontAsk",
    "--effort",
    efforts[preference] ?? "low",
    ...(model ? ["--model", model] : []),
  ];
}

const count = (value) =>
  Number.isInteger(value) && value >= 0 ? value : undefined;

/**
 * Reads the single JSON result printed by `claude -p --output-format json`.
 * Only fields the CLI reported are returned; nothing is estimated.
 */
export function readResult(stdout, preference = "fast") {
  let envelope;
  try {
    envelope = JSON.parse(stdout.trim());
  } catch {
    throw new Error("invalid");
  }
  if (!envelope || typeof envelope !== "object" || envelope.type !== "result")
    throw new Error("invalid");
  const text = typeof envelope.result === "string" ? envelope.result : "";
  if (envelope.is_error || envelope.subtype !== "success")
    throw new Error(classifyFailure(text || String(envelope.subtype)));
  // A tool request or a second turn means the answer did not come from the
  // supplied data alone.
  if (
    (Array.isArray(envelope.permission_denials) &&
      envelope.permission_denials.length) ||
    (Number.isInteger(envelope.num_turns) && envelope.num_turns > 1)
  )
    throw new Error("invalid");
  if (text.length > 70_000) throw new Error("invalid");
  let data;
  try {
    data = JSON.parse(
      text.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/g, ""),
    );
  } catch {
    throw new Error("invalid");
  }
  const models =
    envelope.modelUsage && typeof envelope.modelUsage === "object"
      ? Object.keys(envelope.modelUsage)
      : [];
  const usage = envelope.usage ?? {};
  const input = count(usage.input_tokens);
  const created = count(usage.cache_creation_input_tokens) ?? 0;
  const cached = count(usage.cache_read_input_tokens);
  const output = count(usage.output_tokens);
  const inputTokens =
    input === undefined ? undefined : input + created + (cached ?? 0);
  return {
    data,
    ...(models.length ? { model: models.join(", ").slice(0, 120) } : {}),
    transmittedEffort: efforts[preference] ?? "low",
    usage: {
      inputTokens,
      outputTokens: output,
      cachedInputTokens: cached,
      cacheWriteInputTokens: count(usage.cache_creation_input_tokens),
      totalTokens:
        inputTokens !== undefined && output !== undefined
          ? inputTokens + output
          : undefined,
    },
  };
}

export async function runClaude(signal, prompt, preference = "fast", options) {
  signal.throwIfAborted();
  const child = claudeProcess(turnArgs(preference, options?.model));
  let stdout = "";
  let stderr = "";
  let failure;
  const stop = (kind) => {
    failure ??= kind;
    child.kill("SIGKILL");
  };
  const abort = () => stop("timeout");
  signal.addEventListener("abort", abort, { once: true });
  child.stdout.on("data", (chunk) => {
    stdout += chunk;
    if (stdout.length > 512_000) stop("invalid");
  });
  child.stderr.on("data", (chunk) => {
    if (stderr.length < 8_000) stderr += chunk;
  });
  child.stdin.on("error", () => stop("unavailable"));
  // The prompt goes through stdin, never through a shell or an argument.
  child.stdin.end(prompt);
  try {
    const [code] = await once(child, "close");
    if (failure) throw new Error(failure);
    if (code !== 0 && !stdout.trim()) throw new Error(classifyFailure(stderr));
    return {
      ...readResult(stdout, preference),
      transmittedModel: options?.model,
    };
  } catch (error) {
    throw new Error(
      ["session", "quota", "timeout", "invalid"].includes(error.message)
        ? error.message
        : "unavailable",
    );
  } finally {
    signal.removeEventListener("abort", abort);
  }
}

/**
 * Accepts only a signed-in Claude subscription. Console or API-key
 * authentication would bill per request, so it is treated as no session.
 */
export function readAuthStatus(stdout) {
  let status;
  try {
    status = JSON.parse(stdout);
  } catch {
    throw new Error("unavailable");
  }
  if (status?.loggedIn !== true || status.authMethod !== "claude.ai")
    throw new Error("session");
}

export async function checkSession(signal) {
  signal.throwIfAborted();
  const child = claudeProcess(["auth", "status", "--json"]);
  const stop = () => child.kill("SIGKILL");
  signal.addEventListener("abort", stop, { once: true });
  let stdout = "";
  child.stdout.on("data", (chunk) => {
    if (stdout.length < 16_000) stdout += chunk;
  });
  child.stderr.resume();
  child.stdin.end();
  try {
    await once(child, "close");
  } catch {
    throw new Error("unavailable");
  } finally {
    signal.removeEventListener("abort", stop);
  }
  if (signal.aborted) throw new Error("timeout");
  readAuthStatus(stdout);
}

/** Version reported by the installed CLI, for example `2.1.318`. */
export async function cliVersion() {
  const child = claudeProcess(["--version"]);
  let stdout = "";
  child.stdout.on("data", (chunk) => (stdout += chunk));
  child.stderr.resume();
  child.stdin.end();
  await once(child, "close").catch(() => undefined);
  return stdout.match(/\d+\.\d+\.\d+/)?.[0];
}
