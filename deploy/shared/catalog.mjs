// Read-only protocol calls. No prompts, thread creation, configuration writes or credentials.
import { createInterface } from "node:readline";

function optionId(value) {
  return typeof value === "string" && /^[\w .:/+()-]{1,100}$/u.test(value)
    ? value
    : null;
}
export async function inspectCatalog(provider, call, notify) {
  const clientInfo = { name: "vokai", version: "0.1.0" };
  if (provider === "codex") {
    await call("initialize", {
      clientInfo,
      capabilities: { experimentalApi: false },
    });
    notify("initialized");
    const models = [];
    let cursor = null;
    const cursors = new Set();
    do {
      const page = await call("model/list", {
        limit: 50,
        includeHidden: false,
        cursor,
      });
      for (const m of page.data) {
        if (m.hidden || !optionId(m.id)) continue;
        models.push({
          id: m.id,
          model: optionId(m.model),
          default: !!m.isDefault,
          efforts: (m.supportedReasoningEfforts ?? [])
            .map((e) => optionId(e.reasoningEffort))
            .filter(Boolean),
        });
      }
      cursor = page.nextCursor;
      if (
        cursor &&
        (cursors.has(cursor) || cursors.size >= 10 || models.length >= 200)
      )
        throw Error("catalog truncated");
      cursors.add(cursor);
    } while (cursor);
    const quota = await call("account/rateLimits/read").catch(() => null);
    const windows = [quota?.rateLimits?.primary, quota?.rateLimits?.secondary]
      .filter(
        (w) =>
          Number.isFinite(w?.usedPercent) &&
          w.usedPercent >= 0 &&
          w.usedPercent <= 100,
      )
      .map((w) => ({
        usedPercent: w.usedPercent,
        minutes: Number.isInteger(w.windowDurationMins)
          ? w.windowDurationMins
          : null,
      }));
    return { models, windows };
  }
  if (provider !== "antigravity") throw Error("unsupported provider");
  const hello = await call("initialize", {
    protocolVersion: 1,
    clientCapabilities: {},
    clientInfo,
  });
  if (hello.protocolVersion !== 1) throw Error("unsupported protocol");
  const session = await call("session/new", {
    cwd: "/workspace",
    mcpServers: [],
  });
  return {
    options: (session.configOptions ?? [])
      .filter((o) => ["model", "thought_level", "thought"].includes(o.category))
      .map((o) => ({
        category: o.category,
        current: optionId(o.currentValue),
        options: o.options
          .flatMap((opt) => opt.options ?? [opt])
          .map((opt) => ({
            id: optionId(opt.value),
            name: optionId(opt.name),
          })),
      })),
  };
}

export async function readCatalog(provider, child) {
  child.on("error", () => child.stdout.destroy());
  child.stdin.on("error", () => child.stdout.destroy());
  const rpc = provider === "antigravity" ? { jsonrpc: "2.0" } : {};
  const lines = createInterface({ input: child.stdout });
  child.stderr.resume();
  const reader = lines[Symbol.asyncIterator]();
  let id = 0;
  const send = (message) =>
    child.stdin.write(JSON.stringify({ ...rpc, ...message }) + "\n");
  const timer = setTimeout(() => child.kill("SIGKILL"), 12000);
  try {
    return await inspectCatalog(
      provider,
      async (method, params) => {
        send({ id: ++id, method, params });
        while (true) {
          const line = await reader.next();
          if (line.done) throw Error("closed");
          const msg = JSON.parse(line.value);
          if (msg.method && msg.id != null) throw Error("unexpected request");
          if (msg.id !== id) continue;
          if (msg.error) throw Error("unsupported");
          return msg.result;
        }
      },
      (method) => send({ method }),
    );
  } finally {
    clearTimeout(timer);
    lines.close();
    child.stdin.end();
    child.kill();
  }
}
