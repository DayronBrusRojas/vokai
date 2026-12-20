import {
  pilotCall,
  pilotEnabled,
  pilotProfile,
  pilotProfiles,
} from "../../../agents/pilot-service.ts";
import { AgentFailure } from "../../../domain/agent-runtime.ts";
import {
  claimConnection,
  claimedProfiles,
  connectionByRef,
  detachConnection,
  listConnections,
  listTaskRoutes,
  recordCheck,
  reorderConnections,
  saveTaskRoute,
  setPrimary,
  updateConnection,
} from "../data-access/connections.repository.ts";
import type { AgentProvider } from "../policy.ts";
import type { AgentAction } from "../schemas/connection.schema.ts";
import type {
  ActiveRoute,
  AgentsView,
  ConnectionRow,
  ConnectionView,
  LoginAttempt,
  LoginKind,
} from "../types/connection.types.ts";
import { resolveRoute } from "./routing.service.ts";

/** How each official CLI signs in. Claude Code is signed in by the operator. */
export const LOGIN_KIND: Record<AgentProvider, LoginKind> = {
  antigravity: "code",
  codex: "device",
  claude: "operator",
};
/** Only Antigravity exposes remaining usage (`agy usage --json`). */
const QUOTA_SUPPORTED: Record<AgentProvider, boolean> = {
  antigravity: true,
  codex: false,
  claude: false,
};

export class ConnectionError extends Error {
  readonly status: number;
  constructor(message: string, status = 409) {
    super(message);
    this.status = status;
  }
}

async function liveState(ref: string) {
  if (!pilotEnabled(ref))
    return { serviceError: false, busy: false, attempt: null };
  try {
    const [attempt, activity] = await Promise.all([
      pilotCall<LoginAttempt | null>(
        "/login",
        "GET",
        undefined,
        undefined,
        ref,
      ),
      pilotCall<{ busy: boolean }>(
        "/activity",
        "GET",
        undefined,
        undefined,
        ref,
      ),
    ]);
    return { serviceError: false, busy: Boolean(activity.busy), attempt };
  } catch {
    // One unreachable service must not hide the other connections.
    return { serviceError: true, busy: false, attempt: null };
  }
}

async function connectionView(row: ConnectionRow): Promise<ConnectionView> {
  const ref = row.profile_ref;
  return {
    id: row.id,
    ref,
    provider: row.provider,
    name: row.name,
    attached: row.attached,
    verified: row.verified,
    enabled: row.enabled,
    lastChecked: row.last_checked,
    mode: row.reasoning_mode,
    model: row.model,
    primary: row.primary_agent,
    priority: row.priority,
    serviceEnabled: pilotEnabled(ref),
    ...(await liveState(ref)),
    loginKind: LOGIN_KIND[row.provider],
    quotaSupported: QUOTA_SUPPORTED[row.provider],
  };
}

async function activeRoute(
  owner: string,
  rows: ConnectionRow[],
  operation?: string,
): Promise<ActiveRoute | null> {
  try {
    const route = await resolveRoute(
      owner,
      operation ? { readingId: owner, operation } : undefined,
    );
    const row = rows.find((item) => item.id === route.connectionId);
    return {
      ref: route.ref,
      name: row?.name ?? route.ref,
      provider: route.provider,
      mode: route.mode,
      model: route.model,
      reason: route.reason,
    };
  } catch {
    return null;
  }
}

export async function agentsView(owner: string): Promise<AgentsView> {
  const [rows, routes, claimed] = await Promise.all([
    listConnections(owner),
    listTaskRoutes(owner),
    claimedProfiles(),
  ]);
  const [connections, active, reader] = await Promise.all([
    Promise.all(
      rows
        .filter((row) => row.attached || pilotEnabled(row.profile_ref))
        .map(connectionView),
    ),
    activeRoute(owner, rows),
    activeRoute(owner, rows, "reader_lookup"),
  ]);
  const own = new Set(rows.map((row) => row.profile_ref));
  return {
    enabled: pilotEnabled(),
    connections,
    available: pilotProfiles()
      .filter((item) => pilotEnabled(item.ref))
      .filter((item) => !claimed.has(item.ref) || own.has(item.ref))
      .filter(
        (item) =>
          !rows.some((row) => row.profile_ref === item.ref && row.attached),
      )
      .map((item) => ({
        ref: item.ref,
        provider: item.provider,
        label: item.label,
        loginKind: LOGIN_KIND[item.provider],
      })),
    routes,
    active,
    reader,
  };
}

/** Runs one management action for the owner. Returns a login attempt or quota. */
export async function runAgentAction(owner: string, action: AgentAction) {
  if (action.action === "order") {
    await reorderConnections(owner, action.refs);
    return {};
  }
  if (action.action === "route") {
    const row = action.connection
      ? await connectionByRef(owner, action.connection)
      : undefined;
    if (action.connection && !row?.attached)
      throw new ConnectionError("Elige una conexión vinculada.");
    await saveTaskRoute(owner, action.task, row?.id ?? null, action.mode);
    return {};
  }
  const ref = action.ref ?? action.provider ?? "antigravity";
  const profile = pilotProfile(ref);
  if (!profile || !pilotEnabled(ref))
    throw new ConnectionError(
      "Este agente no está habilitado en este servidor.",
    );
  const call = <T>(path: string, body?: unknown) =>
    pilotCall<T>(path, "POST", body, undefined, ref);
  const row =
    action.action === "connect"
      ? await claimConnection(owner, ref, profile.provider, profile.label)
      : await connectionByRef(owner, ref);
  if (!row)
    throw new ConnectionError(
      "Esta conexión pertenece a otro espacio de trabajo.",
      403,
    );
  const check = async (attach: boolean) => {
    let connected = true;
    try {
      await pilotCall("/check", "POST", undefined, undefined, ref);
    } catch (error) {
      if (!(error instanceof AgentFailure) || error.kind !== "session")
        throw error;
      connected = false;
    }
    await recordCheck(owner, ref, connected, attach);
    return connected;
  };

  const models = async () => {
    if (!row.attached || !row.verified)
      throw new ConnectionError(
        "Comprueba la conexi?n antes de elegir un modelo.",
      );
    const result = await call<{ models?: unknown }>("/models");
    const list: unknown[] = Array.isArray(result?.models) ? result.models : [];
    return [
      ...new Set(
        list.filter(
          (id): id is string =>
            typeof id === "string" &&
            id !== "default" &&
            /^[a-z0-9][a-z0-9.:-]{0,63}$/.test(id),
        ),
      ),
    ].slice(0, 200);
  };
  switch (action.action) {
    case "connect":
      if (await check(true)) return {};
      if (LOGIN_KIND[profile.provider] === "operator")
        throw new ConnectionError(
          "Inicia sesión en el servidor con «claude auth login» dentro del perfil aislado y vuelve a comprobar.",
        );
      return { attempt: await call<LoginAttempt>("/login/start") };
    case "attach":
      if (!(await check(true)))
        throw new ConnectionError("La sesión todavía requiere autorización.");
      return {};
    case "check":
      await check(false);
      return {};
    case "primary":
      if (!row.attached || !row.verified)
        throw new ConnectionError(`Comprueba la conexión de ${row.name}.`);
      await setPrimary(owner, ref);
      return {};
    case "cancel":
      return {
        attempt: await call<LoginAttempt>("/login/cancel", { id: action.id }),
      };
    case "confirm":
      return {
        attempt: await call<LoginAttempt>("/login/confirm", {
          id: action.id,
          code: action.code,
        }),
      };
    case "quota":
      if (!QUOTA_SUPPORTED[profile.provider] || !row.verified)
        throw new ConnectionError("Este proveedor no informa el uso restante.");
      return { quota: await call<unknown>("/quota") };
    case "rename":
      await updateConnection(owner, ref, { name: action.name });
      return {};
    case "preference":
      await updateConnection(owner, ref, { mode: action.mode });
      return {};
    case "enabled":
      await updateConnection(owner, ref, { enabled: action.enabled });
      return {};
    case "models":
      return { models: await models() };
    case "model":
      if (action.model !== null && !(await models()).includes(action.model))
        throw new ConnectionError(
          "Ese modelo no está disponible para este agente.",
          400,
        );
      await updateConnection(owner, ref, { model: action.model });
      return {};
    case "disconnect":
      await detachConnection(owner, ref);
      // The provider session stays in its volume; Vokai only stops using it.
      await call("/interrupt").catch(() => undefined);
      return {};
  }
}
