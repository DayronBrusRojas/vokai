import {
  AgentFailure,
  type AgentFailureKind,
} from "../domain/agent-runtime.ts";
import type { LanguageModelProvider } from "../domain/providers.ts";
import { database } from "../storage/decks.ts";

export interface PilotAccount {
  name: string;
  attached: boolean;
  verified: boolean;
  last_checked: string | null;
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
      ["http://localhost", "http://127.0.0.1", "http://[::1]"].includes(
        new URL(origin).origin.replace(/:\d+$/, ""),
      ) &&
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
  return (
    request.headers.get("sec-fetch-site") === "same-origin" ||
    request.headers.get("origin") === origin
  );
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
    "SELECT name, attached, verified, last_checked FROM vokai_agent_pilot WHERE provider='antigravity' AND owner_id=$1",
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

const antigravity: LanguageModelProvider = {
  id: "antigravity",
  capabilities: ["structuredOutput", "textGeneration"],
  requiresApiKey: false,
  billingMode: "existing-plan",
  async generate({ outputSchema, data }, signal) {
    const properties = outputSchema.properties as Record<
      string,
      { items?: { properties?: object } }
    >;
    const kind = properties.englishExample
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
                    "spanishMeaning" in properties.entries.items.properties
                  ? "translations"
                  : "meanings";
    const result = await pilotCall<{ data: unknown }>(
      "/learn",
      "POST",
      { kind, data, outputSchema },
      signal,
    );
    return result.data;
  },
};

const authorizedProviders = new WeakSet<LanguageModelProvider>();

export function isAuthorizedPilotProvider(provider: LanguageModelProvider) {
  return authorizedProviders.has(provider);
}

function accountProvider(owner: string): LanguageModelProvider {
  const provider: LanguageModelProvider = {
    ...antigravity,
    async generate(input, signal) {
      const account = await getPilotAccount(owner);
      if (!account?.attached || !account.verified)
        throw new AgentFailure("session");
      try {
        return await antigravity.generate(input, signal);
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

export async function pilotLanguageModel(owner: string) {
  if (!pilotEnabled()) throw new AgentFailure("session");
  const account = await getPilotAccount(owner);
  if (account?.attached && account.verified) return accountProvider(owner);
  throw new AgentFailure("session");
}
