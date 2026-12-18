import {
  AgentFailure,
  type AgentFailureKind,
} from "../domain/agent-runtime.ts";
import type { LanguageModelProvider } from "../domain/providers.ts";
import type { ExecutionScope } from "../domain/agent-usage.ts";
import { trackAgentExecution } from "../storage/agent-usage.ts";
import { database } from "../storage/decks.ts";
import { learningTask } from "./learning-task.ts";

import type { PilotAccount, PilotService } from "./pilot-types.ts";

export type {
  PilotAccount,
  PilotAttempt,
  PilotQuota,
  PilotService,
} from "./pilot-types.ts";

const services = {
  antigravity: {
    label: "Antigravity",
    url: "http://antigravity:3812",
    env: "VOKAI_AGENT_PILOT_URL",
  },
  codex: {
    label: "OpenAI Codex",
    url: "http://codex:3813",
    env: "VOKAI_CODEX_PILOT_URL",
  },
} as const;

/** Without a service, reports whether any private agent service is enabled. */
export function pilotEnabled(service?: PilotService): boolean {
  if (!service) return pilotEnabled("antigravity") || pilotEnabled("codex");
  const origin = process.env.VOKAI_AGENT_PILOT_ORIGIN;
  const url = process.env[services[service].env];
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
          url === services[service].url)) &&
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
  service: PilotService = "antigravity",
): Promise<T> {
  if (!pilotEnabled(service)) throw new AgentFailure("session");
  const response = await fetch(
    new URL(path, process.env[services[service].env]),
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
  if (response.status === 409) throw new PilotBusyError(service);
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
  constructor(service: PilotService = "antigravity") {
    super(`${services[service].label} está procesando otra solicitud.`);
  }
}

export async function getPilotAccount(
  owner: string,
  service: PilotService = "antigravity",
) {
  const {
    rows: [row],
  } = await database().query<PilotAccount>(
    "SELECT name, attached, verified, last_checked, reasoning_mode, primary_agent FROM vokai_agent_pilot WHERE provider=$2 AND owner_id=$1",
    [owner, service],
  );
  return row;
}

export async function claimPilot(
  owner: string,
  service: PilotService = "antigravity",
) {
  await database().query(
    "INSERT INTO vokai_agent_pilot (provider, owner_id, name) VALUES ($2, $1, $3) ON CONFLICT DO NOTHING",
    [owner, service, services[service].label],
  );
  return getPilotAccount(owner, service);
}

export async function checkPilot(
  owner: string,
  attach: boolean,
  service: PilotService = "antigravity",
) {
  let connected = true;
  try {
    await pilotCall("/check", "POST", undefined, undefined, service);
  } catch (error) {
    if (!(error instanceof AgentFailure) || error.kind !== "session")
      throw error;
    connected = false;
  }
  await database().query(
    "UPDATE vokai_agent_pilot SET verified=$2, last_checked=now(), attached=attached OR ($2 AND $3) WHERE provider=$4 AND owner_id=$1",
    [owner, connected, attach, service],
  );
  return connected;
}

/** Makes one attached account the agent that prepares the owner's work. */
export async function choosePrimaryPilot(owner: string, service: PilotService) {
  await database().query(
    "UPDATE vokai_agent_pilot SET primary_agent = attached AND provider=$2 WHERE owner_id=$1",
    [owner, service],
  );
}

/** The primary connected account, otherwise Antigravity, otherwise Codex. */
export async function activePilotService(owner: string) {
  const { rows } = await database().query<{
    provider: PilotService;
    primary_agent: boolean;
  }>(
    "SELECT provider, primary_agent FROM vokai_agent_pilot WHERE owner_id=$1 AND attached AND verified",
    [owner],
  );
  const ready = rows.filter((row) => pilotEnabled(row.provider));
  return (
    ready.find((row) => row.primary_agent) ??
    ready.find((row) => row.provider === "antigravity") ??
    ready[0]
  )?.provider;
}

const authorizedProviders = new WeakSet<LanguageModelProvider>();

export function isAuthorizedPilotProvider(provider: LanguageModelProvider) {
  return authorizedProviders.has(provider);
}

function accountProvider(
  owner: string,
  preference: PilotAccount["reasoning_mode"],
  service: PilotService,
  scope?: ExecutionScope,
): LanguageModelProvider {
  let model: string | undefined;
  let attemptModel: string | undefined;
  const provider: LanguageModelProvider = {
    id: service,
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
            service,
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
      const account = await getPilotAccount(owner, service);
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
          service,
        );
        if (typeof response.model === "string")
          model = attemptModel = response.model.slice(0, 120);
        return response.data;
      } catch (error) {
        if (error instanceof AgentFailure && error.kind === "session") {
          await database().query(
            "UPDATE vokai_agent_pilot SET verified=false, last_checked=now() WHERE provider=$2 AND owner_id=$1 AND attached",
            [owner, service],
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
  const service = await activePilotService(owner);
  const account = service && (await getPilotAccount(owner, service));
  if (service && account?.attached && account.verified)
    return accountProvider(
      owner,
      preference ?? account.reasoning_mode,
      service,
      scope,
    );
  throw new AgentFailure("session");
}
