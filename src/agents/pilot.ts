import {
  AgentFailure,
  type AgentFailureKind,
} from "../domain/agent-runtime.ts";
import type { LanguageModelProvider } from "../domain/providers.ts";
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
  const response = await fetch(
    new URL(path, process.env.VOKAI_AGENT_PILOT_URL),
    {
      method,
      headers: {
        Authorization: `Bearer ${process.env.VOKAI_AGENT_PILOT_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: signal ?? AbortSignal.timeout(20_000),
      cache: "no-store",
      redirect: "error",
    },
  ).catch(() => {
    throw new AgentFailure(signal?.aborted ? "timeout" : "unavailable");
  });
  const result = await response.json();
  if (response.ok) return result as T;
  if (response.status === 409) throw new PilotBusyError();
  const kind: AgentFailureKind = [
    "session",
    "quota",
    "timeout",
    "invalid",
  ].includes(result.error)
    ? result.error
    : "unavailable";
  throw new AgentFailure(kind);
}

export class PilotBusyError extends Error {
  constructor() {
    super("Antigravity está procesando otra solicitud.");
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

function accountProvider(
  owner: string,
  preference: PilotAccount["reasoning_mode"],
  scope?: ExecutionScope,
): LanguageModelProvider {
  let model: string | undefined;
  let attemptModel: string | undefined;
  const provider: LanguageModelProvider = {
    id: "antigravity",
    capabilities: ["structuredOutput", "textGeneration"],
    requiresApiKey: false,
    billingMode: "existing-plan",
    combinedLearning: true,
    modelName: () => model,
    ...(scope && {
      async trackAttempt(schema, retry) {
        try {
          const finish = await trackAgentExecution(
            owner,
            "antigravity",
            "isolated-profile",
            scope,
            learningTask(schema),
            retry,
          );
          return async (outcome) => {
            try {
              await finish(outcome, attemptModel);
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
    async generate({ outputSchema, data }, signal) {
      attemptModel = undefined;
      const account = await getPilotAccount(owner);
      if (!account?.attached || !account.verified)
        throw new AgentFailure("session");
      try {
        const response = await pilotCall<{ data: unknown; model?: string }>(
          "/learn",
          "POST",
          {
            kind: learningTask(outputSchema),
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
        if (typeof response.model === "string")
          model = attemptModel = response.model.slice(0, 120);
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
