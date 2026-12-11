import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

export function agentProcess(args) {
  return spawn(
    "agy",
    ["acp", "--disable-telemetry", "--log-file", "/tmp/acp.log", ...args],
    {
      cwd: "/workspace",
      env: {
        HOME: "/home/node",
        PATH: process.env.PATH,
        TMPDIR: "/tmp",
        SSH_CONNECTION: "127.0.0.1 0 127.0.0.1 22",
      },
      stdio: ["pipe", "pipe", "pipe"],
    },
  );
}

export async function runAcp(signal, prompt) {
  signal.throwIfAborted();
  const agent = agentProcess([]);
  const closed = new Promise((resolve) => agent.once("close", resolve));
  agent.stderr.resume();
  const lines = createInterface({ input: agent.stdout });
  const pending = new Map();
  let nextId = 0;
  let sessionId;
  let output = "";
  let failure;
  function terminate(kind) {
    failure ??= kind;
    for (const request of pending.values()) request.reject(new Error(failure));
    pending.clear();
    agent.kill("SIGKILL");
  }
  const abort = () => terminate("timeout");
  signal.addEventListener("abort", abort, { once: true });
  agent.on("error", () => terminate("unavailable"));
  agent.on("exit", () => terminate("unavailable"));
  agent.stdin.on("error", () => terminate("unavailable"));
  function send(message) {
    agent.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
  }
  function request(method, params) {
    if (failure) throw new Error(failure);
    return new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      send({ id, method, params });
    });
  }
  lines.on("line", (line) => {
    if (line.length > 256_000) return terminate("invalid");
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return terminate("invalid");
    }
    if (!message || typeof message !== "object") return terminate("invalid");
    if (message.method && message.id != null) {
      if (message.method === "session/request_permission")
        send({ id: message.id, result: { outcome: { outcome: "cancelled" } } });
      return terminate("unavailable");
    }
    if (
      message.method === "session/update" &&
      message.params?.sessionId === sessionId
    ) {
      const update = message.params.update;
      if (update?.sessionUpdate === "tool_call")
        return terminate("unavailable");
      if (
        update?.sessionUpdate === "agent_message_chunk" &&
        update.content?.type === "text"
      ) {
        output += update.content.text;
        if (output.length > 70_000) terminate("invalid");
      }
      return;
    }
    const call = pending.get(message.id);
    if (!call) return;
    pending.delete(message.id);
    if (!message.error) return call.resolve(message.result);
    const { code, message: reason, data } = message.error;
    const detail = JSON.stringify([reason, data]);
    const kind = /quota|resource.exhausted|rate.limit|\b429\b/i.test(detail)
      ? "quota"
      : /authenticat|unauthorized|\b401\b/i.test(detail) ||
          (code === -32000 && !sessionId)
        ? "session"
        : "unavailable";
    call.reject(new Error(kind));
  });
  try {
    const initialized = await request("initialize", {
      protocolVersion: 1,
      clientCapabilities: {},
      clientInfo: { name: "vokai", version: "0.1.0" },
    });
    if (initialized?.protocolVersion !== 1) throw new Error("unavailable");
    ({ sessionId } = await request("session/new", {
      cwd: "/workspace",
      mcpServers: [],
    }));
    if (typeof sessionId !== "string") throw new Error("invalid");
    if (!prompt) return;
    const reply = await request("session/prompt", {
      sessionId,
      prompt: [{ type: "text", text: prompt }],
    });
    if (reply?.stopReason !== "end_turn") throw new Error("invalid");
    try {
      return JSON.parse(
        output.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/g, ""),
      );
    } catch {
      throw new Error("invalid");
    }
  } finally {
    signal.removeEventListener("abort", abort);
    lines.close();
    agent.kill("SIGKILL");
    await closed;
  }
}
