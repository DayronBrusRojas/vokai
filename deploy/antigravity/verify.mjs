import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

const source = "Mara hesitated at the bridge. The keeper raised a lantern.";
const schema = {
  candidates: [
    {
      form: "exact source substring",
      lemma: "English lemma",
      explanation: "brief Spanish meaning",
    },
  ],
};
const prompt = [
  "Complete one educational vocabulary task for a Spanish-speaking learner.",
  "Use only the supplied fictional text. Do not invoke tools, read files, delegate, or browse.",
  "Return only a JSON object with two candidates, matching this example shape:",
  JSON.stringify(schema),
  JSON.stringify({ source }),
].join("\n");

const pending = new Map();
const child = spawn(
  "agy",
  ["acp", "--disable-telemetry", "--log-file", "/tmp/pilot-acp.log"],
  {
    cwd: "/workspace",
    stdio: ["pipe", "pipe", "ignore"],
  },
);
const stream = createInterface({ input: child.stdout });
let nextId = 1;
let received = "";
let tools = 0;
let activeSession = "";
const send = (message) =>
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
const request = (method, params) =>
  new Promise((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    send({ method, params, id });
  });
const failPending = (failure) => {
  for (const value of pending.values()) value.reject(failure);
  pending.clear();
};
stream.on("line", (line) => {
  let message;
  try {
    if (line.length > 120000) throw new Error();
    message = JSON.parse(line);
  } catch {
    failPending(new Error("Respuesta ACP no válida."));
    child.kill();
    return;
  }
  if (message.method && message.id != null) {
    if (message.method === "session/request_permission") {
      tools++;
      send({ id: message.id, result: { outcome: { outcome: "cancelled" } } });
    } else {
      send({
        id: message.id,
        error: { code: -32601, message: "Method not available" },
      });
    }
    return;
  }
  const update = message.params?.update;
  if (
    message.method === "session/update" &&
    message.params?.sessionId === activeSession
  ) {
    if (update?.sessionUpdate === "tool_call") {
      tools++;
      send({ method: "session/cancel", params: { sessionId: activeSession } });
    }
    if (
      update?.sessionUpdate === "agent_message_chunk" &&
      update.content?.type === "text"
    ) {
      received += update.content.text;
      if (received.length > 12000) {
        failPending(new Error("La respuesta del piloto superó el límite."));
        child.kill();
      }
    }
    return;
  }
  const call = pending.get(message.id);
  if (call) {
    pending.delete(message.id);
    if (message.error) {
      call.reject(
        new Error(
          message.error.code === -32000
            ? "El runtime requiere iniciar sesión en el perfil aislado."
            : "El runtime rechazó la petición ACP.",
        ),
      );
    } else call.resolve(message.result);
  }
});
child.on("error", () =>
  failPending(new Error("No se pudo iniciar el runtime.")),
);
child.stdin.on("error", () =>
  failPending(new Error("Se cerró la conexión ACP.")),
);
child.on("exit", () =>
  failPending(new Error("Se cerró el runtime antes de terminar.")),
);
const cancel = () => {
  if (activeSession && child.stdin.writable)
    send({ method: "session/cancel", params: { sessionId: activeSession } });
  failPending(new Error("El piloto se interrumpió."));
  child.kill();
};
process.once("SIGTERM", cancel);
process.once("SIGINT", cancel);
const timer = setTimeout(cancel, 120000);
const started = performance.now();
try {
  const initialized = await request("initialize", {
    protocolVersion: 1,
    clientCapabilities: {},
    clientInfo: { name: "vokai-pilot", version: "0.1.0" },
  });
  assert.equal(initialized.protocolVersion, 1, "El runtime no negoció ACP v1.");
  const session = await request("session/new", {
    cwd: "/workspace",
    mcpServers: [],
  });
  activeSession = session.sessionId;
  assert.equal(typeof activeSession, "string");
  const reply = await request("session/prompt", {
    sessionId: activeSession,
    prompt: [{ type: "text", text: prompt }],
  });
  assert.equal(tools, 0, "La tarea intentó recurrir a herramientas.");
  assert.equal(reply.stopReason, "end_turn", "El agente no completó la tarea.");
  const result = JSON.parse(
    received.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/g, ""),
  );
  assert.ok(Array.isArray(result.candidates) && result.candidates.length === 2);
  for (const item of result.candidates) {
    assert.ok(
      typeof item.lemma === "string" &&
        item.lemma.length > 0 &&
        item.lemma.length < 70,
    );
    assert.ok(
      typeof item.form === "string" &&
        item.form.length > 0 &&
        source.includes(item.form),
    );
    assert.ok(
      typeof item.explanation === "string" &&
        item.explanation.length > 2 &&
        item.explanation.length < 160,
    );
  }
  console.log(
    JSON.stringify({
      status: "verified",
      protocol: 1,
      validatedCandidates: 2,
      tools,
      elapsedMs: Math.round(performance.now() - started),
    }),
  );
} catch (error) {
  console.error(
    error instanceof SyntaxError
      ? "El agente devolvió JSON no válido."
      : error.message,
  );
  process.exitCode = 1;
} finally {
  clearTimeout(timer);
  stream.close();
  child.stdin.end();
  child.kill();
}
