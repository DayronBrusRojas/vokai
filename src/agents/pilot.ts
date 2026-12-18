import {
  AgentFailure,
  type AgentFailureKind,
} from "../domain/agent-runtime.ts";
import type {
  LanguageModelProvider,
  PromptDescriptor,
} from "../domain/providers.ts";
import {
  assembleAuthoritativePrompt,
  resolvePromptSpec,
} from "../../prompts/registry.mjs";
import type { ExecutionScope } from "../domain/agent-usage.ts";
import { trackAgentExecution } from "../storage/agent-usage.ts";
import { database } from "../storage/decks.ts";

export interface PilotAccount {
  name: string;
  attached: boolean;
  verified: boolean;
  last_checked: string | null;
  reasoning_mode: "fast" | "balanced" | "advanced";
}

export interface PilotQuota {
  checkedAt?: string;
  groups: {
    name: string;
    buckets: {
      window: string;
      remaining: number | null;
      resetsAt: string | null;
    }[];
  }[];
}

export interface PilotAttempt {
  id: string;
  phase:
    | "preparing"
    | "waiting"
    | "verifying"
    | "connected"
    | "expired"
    | "cancelled"
    | "failed";
  url?: string;
  expiresAt: number;
}

export function pilotEnabled() {
  const origin = process.env.VOKAI_AGENT_PILOT_ORIGIN;
  const url = process.env.VOKAI_AGENT_PILOT_URL;
  const token = process.env.VOKAI_AGENT_PILOT_TOKEN;
  if (!origin || !url || !token || token.length < 32) return false;
  try {
    return (
      (["http://localhost", "http://127.0.0.1", "http://[::1]"].includes(
        new URL(origin).origin.replace(/:\d+$/, ""),
      ) ||
        (new URL(origin).protocol === "https:" &&
          process.env.VOKAI_SECURE_COOKIE === "1" &&
          /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(
            process.env.VOKAI_PERSONAL_WORKSPACE_ID ?? "",
          ) &&
          url === "http://antigravity:3812")) &&
      new URL(origin).origin === origin &&
      /^https?:$/.test(new URL(url).protocol)
    );
  } catch {
    return false;
  }
}

export function pilotRequestAllowed(request: Request) {
  if (!pilotEnabled()) return false;
  const origin = process.env.VOKAI_AGENT_PILOT_ORIGIN;
  if (request.headers.get("host") !== new URL(origin!).host) return false;
  const site = request.headers.get("sec-fetch-site");
  const supplied = request.headers.get("origin");
  if (site && site !== "same-origin") return false;
  return supplied ? supplied === origin : site === "same-origin";
}

export async function pilotCall<T>(
  path: string,
  method: "GET" | "POST",
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  if (!pilotEnabled()) throw new AgentFailure("session");
  const timeoutSignal = signal ? undefined : AbortSignal.timeout(20_000);
  const requestSignal = signal ?? timeoutSignal!;
  let response: Response;
  try {
    response = await fetch(new URL(path, process.env.VOKAI_AGENT_PILOT_URL), {
      method,
      headers: {
        Authorization: `Bearer ${process.env.VOKAI_AGENT_PILOT_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: requestSignal,
      cache: "no-store",
      redirect: "error",
    });
  } catch (error) {
    if (
      timeoutSignal?.aborted ||
      (error instanceof Error && error.name === "TimeoutError") ||
      (signal?.aborted &&
        signal.reason instanceof Error &&
        signal.reason.name === "TimeoutError")
    ) {
      throw new AgentFailure("timeout", error);
    }
    if (
      signal?.aborted ||
      (error instanceof Error && error.name === "AbortError")
    ) {
      throw new AgentFailure("cancelled", error);
    }
    const code =
      (error as { cause?: { code?: string }; code?: string } | null)?.cause
        ?.code ??
      (error as { code?: string } | null)?.code ??
      "";
    const detail = `${error instanceof Error ? error.message : ""} ${code}`;
    if (
      error instanceof TypeError ||
      /ECONNREFUSED|ECONNRESET|ENOTFOUND|EAI_AGAIN|UND_ERR|fetch failed/i.test(
        detail,
      )
    ) {
      throw new AgentFailure("network", error);
    }
    throw new AgentFailure("unavailable", error);
  }

  let rawText = "";
  let parsed: Record<string, unknown> | undefined;
  let parseError: unknown;
  try {
    rawText = await response.text();
    const candidate = JSON.parse(rawText) as unknown;
    if (candidate && typeof candidate === "object" && !Array.isArray(candidate))
      parsed = candidate as Record<string, unknown>;
    else parseError = new SyntaxError("Unexpected non-object JSON payload");
  } catch (error) {
    parseError = error;
  }

  if (!parsed) {
    const statusCause =
      parseError ?? new Error(`Non-JSON response (HTTP ${response.status})`);
    if (response.status === 409) throw new PilotBusyError(statusCause);
    if (response.status === 429) throw new AgentFailure("quota", statusCause);
    if (response.status === 401 || response.status === 403)
      throw new AgentFailure("session", statusCause);
    if (response.status === 504) throw new AgentFailure("timeout", statusCause);
    if (response.status === 503)
      throw new AgentFailure("unavailable", statusCause);
    throw new AgentFailure("bad_gateway", statusCause);
  }

  if (response.ok) return parsed as T;
  if (response.status === 409) throw new PilotBusyError();
  if (response.status === 429) throw new AgentFailure("quota");
  if (response.status === 401 || response.status === 403)
    throw new AgentFailure("session");
  if (response.status === 504) throw new AgentFailure("timeout");
  const serverKind = typeof parsed.error === "string" ? parsed.error : "";
  const allowed: readonly AgentFailureKind[] = [
    "session",
    "quota",
    "busy",
    "timeout",
    "invalid",
    "unavailable",
    "bad_gateway",
  ];
  const kind: AgentFailureKind = allowed.includes(
    serverKind as AgentFailureKind,
  )
    ? (serverKind as AgentFailureKind)
    : response.status === 502
      ? "bad_gateway"
      : "unavailable";
  throw new AgentFailure(kind);
}

export class PilotBusyError extends AgentFailure {
  constructor(cause?: unknown) {
    super("busy", cause);
    this.name = "PilotBusyError";
  }
}

export async function getPilotAccount(owner: string) {
  const {
    rows: [row],
  } = await database().query<PilotAccount>(
    "SELECT name, attached, verified, last_checked, reasoning_mode FROM vokai_agent_pilot WHERE provider='antigravity' AND owner_id=$1",
    [owner],
  );
  return row;
}

export async function claimPilot(owner: string) {
  await database().query(
    "INSERT INTO vokai_agent_pilot (provider, owner_id) VALUES ('antigravity', $1) ON CONFLICT DO NOTHING",
    [owner],
  );
  return getPilotAccount(owner);
}

export async function checkPilot(owner: string, attach: boolean) {
  let connected = true;
  try {
    await pilotCall("/check", "POST");
  } catch (error) {
    if (!(error instanceof AgentFailure) || error.kind !== "session")
      throw error;
    connected = false;
  }
  await database().query(
    "UPDATE vokai_agent_pilot SET verified=$2, last_checked=now(), attached=attached OR ($2 AND $3) WHERE provider='antigravity' AND owner_id=$1",
    [owner, connected, attach],
  );
  return connected;
}

function learningTask(outputSchema: Record<string, unknown>) {
  const properties = outputSchema.properties as Record<
    string,
    { items?: { properties?: object } }
  >;
  return properties.paragraphs
    ? "readerChapter"
    : properties.fragmentMeaning
      ? "readerFragment"
      : properties.sentences
        ? "readerSentences"
        : properties.lookup
          ? "readerLookup"
          : properties.englishExample
            ? "example"
            : properties.gloss
              ? "meaning"
              : properties.spanishMeaning
                ? "translation"
                : properties.spanishExample
                  ? "exampleTranslation"
                  : properties.blocks
                    ? "document"
                    : properties.candidates
                      ? "vocabulary"
                      : properties.entries?.items?.properties &&
                          "spanishMeaning" in
                            properties.entries.items.properties
                        ? "gloss" in properties.entries.items.properties
                          ? "combined"
                          : "translations"
                        : "meanings";
}

const authorizedProviders = new WeakSet<LanguageModelProvider>();

export function isAuthorizedPilotProvider(provider: LanguageModelProvider) {
  return authorizedProviders.has(provider);
}

function isValidPromptTrace(
  value: unknown,
): value is PromptDescriptor & { assembledHash: string } {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.taskId === "string" &&
    typeof candidate.version === "string" &&
    typeof candidate.templateHash === "string" &&
    /^[a-f0-9]{64}$/.test(candidate.templateHash) &&
    typeof candidate.assembledHash === "string" &&
    /^[a-f0-9]{64}$/.test(candidate.assembledHash)
  );
}

function accountProvider(
  owner: string,
  preference: PilotAccount["reasoning_mode"],
  scope?: ExecutionScope,
): LanguageModelProvider {
  let model: string | undefined;
  let lastPrompt: PromptDescriptor | undefined;
  const provider: LanguageModelProvider = {
    id: "antigravity",
    capabilities: ["structuredOutput", "textGeneration"],
    requiresApiKey: false,
    billingMode: "existing-plan",
    combinedLearning: true,
    modelName: () => model,
    lastPromptTrace: () => lastPrompt,
    ...(scope && {
      async trackAttempt(schema, retry, prompt) {
        try {
          const taskId = prompt?.taskId ?? learningTask(schema);
          const finish = await trackAgentExecution(
            owner,
            "antigravity",
            "isolated-profile",
            scope,
            taskId,
            retry,
            prompt,
          );
          return async (outcome, effectivePrompt, effectiveModel) => {
            try {
              await finish(outcome, effectiveModel, effectivePrompt ?? prompt);
            } catch {
              console.warn("No se pudo cerrar el registro de ejecución.");
            }
          };
        } catch {
          console.warn("No se pudo guardar el registro de ejecución.");
          return async () => {};
        }
      },
    }),
    async generate({ outputSchema, data, prompt, onTrace }, signal) {
      const taskId = prompt?.taskId ?? learningTask(outputSchema);
      let expectedPrompt: PromptDescriptor;
      try {
        expectedPrompt = prompt
          ? resolvePromptSpec(taskId, { expectedVersion: prompt.version })
          : resolvePromptSpec(taskId);
      } catch (error) {
        throw new AgentFailure("invalid", error);
      }
      if (prompt && prompt.templateHash !== expectedPrompt.templateHash) {
        throw new AgentFailure(
          "invalid",
          new Error(`Prompt template hash mismatch for ${taskId}`),
        );
      }
      const expectedAssembled = assembleAuthoritativePrompt({
        taskId: expectedPrompt.taskId,
        requestedVersion: expectedPrompt.version,
        requestedTemplateHash: expectedPrompt.templateHash,
        outputSchema: outputSchema as { properties?: Record<string, unknown> },
        serializedInput: "",
      });
      if (!expectedAssembled.ok) {
        throw new AgentFailure(
          "invalid",
          new Error(
            `Prompt assembly mismatch for ${taskId}: ${expectedAssembled.reason}`,
          ),
        );
      }
      const account = await getPilotAccount(owner);
      if (!account?.attached || !account.verified)
        throw new AgentFailure("session");
      try {
        const response = await pilotCall<{
          data: unknown;
          model?: string;
          prompt?: unknown;
        }>(
          "/learn",
          "POST",
          {
            kind: taskId,
            promptVersion: expectedPrompt.version,
            templateHash: expectedPrompt.templateHash,
            data,
            outputSchema,
            preference,
            speculative:
              scope?.operation === "reader_prefetch" ||
              scope?.operation === "reader_chapter" ||
              scope?.operation === "reader_preparation",
          },
          signal,
        );
        const callModel =
          typeof response.model === "string"
            ? response.model.slice(0, 120)
            : undefined;
        if (callModel) {
          model = callModel;
          onTrace?.({ model: callModel });
        }
        if (
          !isValidPromptTrace(response.prompt) ||
          response.prompt.taskId !== expectedPrompt.taskId ||
          response.prompt.version !== expectedPrompt.version ||
          response.prompt.templateHash !== expectedPrompt.templateHash ||
          response.prompt.assembledHash !==
            expectedAssembled.trace.assembledHash
        ) {
          throw new AgentFailure(
            "invalid",
            new Error(`Prompt execution trace mismatch for ${taskId}`),
          );
        }
        const callPrompt: PromptDescriptor = {
          taskId: response.prompt.taskId,
          version: response.prompt.version,
          templateHash: response.prompt.templateHash,
          assembledHash: response.prompt.assembledHash,
        };
        lastPrompt = callPrompt;
        onTrace?.({ model: callModel, prompt: callPrompt });
        return response.data;
      } catch (error) {
        if (error instanceof AgentFailure && error.kind === "session") {
          await database().query(
            "UPDATE vokai_agent_pilot SET verified=false, last_checked=now() WHERE provider='antigravity' AND owner_id=$1 AND attached",
            [owner],
          );
        }
        throw error;
      }
    },
  };
  authorizedProviders.add(provider);
  return provider;
}

export async function pilotLanguageModel(
  owner: string,
  scope?: ExecutionScope,
  preference?: PilotAccount["reasoning_mode"],
) {
  if (!pilotEnabled()) throw new AgentFailure("session");
  const account = await getPilotAccount(owner);
  if (account?.attached && account.verified)
    return accountProvider(owner, preference ?? account.reasoning_mode, scope);
  throw new AgentFailure("session");
}
