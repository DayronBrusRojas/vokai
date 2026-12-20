import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

export function agentProcess(args, acp = true) {
  return spawn(
    "agy",
    acp
      ? ["acp", "--disable-telemetry", "--log-file", "/tmp/acp.log", ...args]
      : args,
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

let transport;

/** Only persist a level reported by ACP, even if different from the request. */
export function reportedThought(options, thought) {
  if (!thought?.id) return undefined;
  const current = options.find((item) => item.id === thought.id)?.currentValue;
  return typeof current === "string" && current.length > 0
    ? current
    : undefined;
}

/** Keeps only ACP v1 session usage fields with valid wire types. */
export function readAcpUsage(update) {
  if (
    update?.sessionUpdate !== "usage_update" ||
    !Number.isInteger(update.used) ||
    update.used < 0 ||
    !Number.isInteger(update.size) ||
    update.size < 0
  )
    return undefined;
  const cost = update.cost;
  return {
    contextTokens: update.used,
    contextWindowTokens: update.size,
    ...(cost &&
    typeof cost.amount === "number" &&
    Number.isFinite(cost.amount) &&
    typeof cost.currency === "string"
      ? { cost: { amount: cost.amount, currency: cost.currency.slice(0, 12) } }
      : {}),
  };
}

export function closeAcp() {
  transport?.stop();
  transport = undefined;
}

export function verifyAcpSelection(requested, selected, effort, wanted) {
  if (requested && (selected !== requested || effort !== wanted))
    throw Error("unavailable");
}
export async function runAcp(
  signal,
  prompt,
  preference = "fast",
  { model } = {},
) {
  if (!transport?.available()) {
    closeAcp();
    transport = openAcp();
  }
  return transport.run(signal, prompt, preference, model);
}

function openAcp() {
  const agent = agentProcess([]);
  agent.stderr.resume();
  const lines = createInterface({ input: agent.stdout });
  const pending = new Map();
  let nextId = 0;
  let sessionId;
  let output = "";
  let acpUsage;
  let failure;
  let initialized;
  let runs = 0;
  let idle;
  function terminate(kind) {
    failure ??= kind;
    clearTimeout(idle);
    for (const request of pending.values()) request.reject(new Error(failure));
    pending.clear();
    lines.close();
    agent.kill("SIGKILL");
  }
  const abort = () => terminate("timeout");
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
      acpUsage = readAcpUsage(update) ?? acpUsage;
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
  async function run(signal, prompt, preference, model) {
    signal.throwIfAborted();
    clearTimeout(idle);
    runs++;
    output = "";
    acpUsage = undefined;
    signal.addEventListener("abort", abort, { once: true });
    try {
      initialized ??= request("initialize", {
        protocolVersion: 1,
        clientCapabilities: {},
        clientInfo: { name: "vokai", version: "0.1.0" },
      });
      if ((await initialized)?.protocolVersion !== 1)
        throw new Error("unavailable");
      const session = await request("session/new", {
        cwd: "/workspace",
        mcpServers: [],
      });
      ({ sessionId } = session);
      if (typeof sessionId !== "string") throw new Error("invalid");
      if (!prompt) return;
      let options = session.configOptions ?? [];
      async function configure(option, value) {
        if (!value || value === option.currentValue) return;
        const result = await request("session/set_config_option", {
          sessionId,
          configId: option.id,
          value,
        });
        if (Array.isArray(result?.configOptions))
          options = result.configOptions;
      }
      const modelOption = options.find((item) => item.category === "model");
      const models =
        modelOption?.options?.flatMap((option) => option.options ?? [option]) ??
        [];
      if (model) {
        if (!models.some((item) => item.value === model))
          throw Error("unavailable");
        await configure(modelOption, model);
      } else if (preference === "fast") {
        const flash = models.find((option) =>
          /gemini.*flash/i.test(option.name ?? option.value),
        );
        if (flash) await configure(modelOption, flash.value);
        else if (
          /carbon|fable|astra|\bpro\b/i.test(
            models.find((item) => item.value === modelOption?.currentValue)
              ?.name ??
              modelOption?.currentValue ??
              "",
          )
        )
          throw new Error("unavailable");
      }
      const thought = options.find(
        (item) =>
          item.category === "thought_level" || item.category === "thought",
      );
      const wanted = { fast: "low", balanced: "medium", advanced: "high" }[
        preference
      ];
      const level = thought?.options
        ?.flatMap((option) => option.options ?? [option])
        .find((item) => item.value === wanted);
      if (level) await configure(thought, level.value);
      const chosenModel = options.find((item) => item.category === "model");
      const effort = reportedThought(options, thought);
      verifyAcpSelection(model, chosenModel?.currentValue, effort, wanted);
      const chosenName = chosenModel?.options
        ?.flatMap((item) => item.options ?? [item])
        .find((item) => item.value === chosenModel.currentValue)?.name;
      const reply = await request("session/prompt", {
        sessionId,
        prompt: [{ type: "text", text: prompt }],
      });
      if (reply?.stopReason !== "end_turn") throw new Error("invalid");
      try {
        const data = JSON.parse(
          output.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/g, ""),
        );
        return {
          data,
          effort,
          transmittedModel: model,
          transmittedEffort: level?.value,
          modelId: chosenModel?.currentValue,
          model: chosenName && [chosenName, effort].filter(Boolean).join(" · "),
          ...(acpUsage ? { acpUsage } : {}),
        };
      } catch {
        throw new Error("invalid");
      }
    } finally {
      signal.removeEventListener("abort", abort);
      sessionId = undefined;
      output = "";
      if (!failure)
        idle = setTimeout(() => terminate("unavailable"), 60_000).unref();
    }
  }
  return {
    run,
    stop: () => terminate("unavailable"),
    available: () => !failure && runs < 32,
  };
}
