import { z } from "zod";
import {
  activePilotService,
  checkPilot,
  choosePrimaryPilot,
  claimPilot,
  getPilotAccount,
  PilotBusyError,
  pilotCall,
  pilotEnabled,
  pilotRequestAllowed,
  type PilotAttempt,
  type PilotQuota,
  type PilotService,
} from "../../../src/agents/pilot";
import { AgentFailure } from "../../../src/domain/agent-runtime";
import { currentOwner, fail } from "../../../src/http/session";
import { database } from "../../../src/storage/decks";

const provider = {
  provider: z.enum(["antigravity", "codex"]).default("antigravity"),
};
const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("connect"), ...provider }),
  z.object({ action: z.literal("check"), ...provider }),
  z.object({ action: z.literal("attach"), ...provider }),
  z.object({ action: z.literal("primary"), ...provider }),
  z.object({ action: z.literal("quota") }),
  z.object({
    action: z.literal("preference"),
    mode: z.enum(["fast", "balanced", "advanced"]),
    ...provider,
  }),
  z.object({
    action: z.literal("rename"),
    name: z.string().trim().min(1).max(60),
    ...provider,
  }),
  z.object({ action: z.literal("disconnect"), ...provider }),
  z.object({ action: z.literal("cancel"), id: z.uuid(), ...provider }),
  z.object({
    action: z.literal("confirm"),
    id: z.uuid(),
    code: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9_/-]{8,512}$/),
  }),
]);
const labels = { antigravity: "Antigravity", codex: "OpenAI Codex" };

function result(data: unknown) {
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}

async function serviceView(owner: string, service: PilotService) {
  if (!pilotEnabled(service)) return { enabled: false };
  const account = await getPilotAccount(owner, service);
  if (!account) {
    const { rowCount } = await database().query(
      "SELECT 1 FROM vokai_agent_pilot WHERE provider=$1",
      [service],
    );
    return { enabled: !rowCount };
  }
  const [attempt, activity] = await Promise.all([
    pilotCall<PilotAttempt | null>(
      "/login",
      "GET",
      undefined,
      undefined,
      service,
    ),
    pilotCall<{ busy: boolean }>(
      "/activity",
      "GET",
      undefined,
      undefined,
      service,
    ),
  ]);
  return { enabled: true, account, attempt, busy: activity.busy };
}

export async function GET(request: Request) {
  const owner = await currentOwner();
  if (!owner) return fail("Inicia sesión.", 401);
  if (!pilotRequestAllowed(request)) return result({ enabled: false });
  try {
    const [antigravity, codex, active] = await Promise.all([
      serviceView(owner, "antigravity"),
      serviceView(owner, "codex").catch(() => ({ enabled: false })),
      activePilotService(owner),
    ]);
    return result({ ...antigravity, codex, active: active ?? null });
  } catch {
    return fail("No se pudo consultar el estado de tus agentes.", 503);
  }
}

export async function POST(request: Request) {
  if (
    !pilotRequestAllowed(request) ||
    request.headers.get("origin") !== process.env.VOKAI_AGENT_PILOT_ORIGIN
  )
    return fail("Solicitud no autorizada.", 403);
  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Revisa los datos de la conexión.");
  const action = parsed.data;
  const service = "provider" in action ? action.provider : "antigravity";
  const label = labels[service];
  if (!pilotEnabled(service))
    return fail(`${label} no está habilitado en este servidor.`, 409);
  const call = <T>(path: string, body?: unknown) =>
    pilotCall<T>(path, "POST", body, undefined, service);
  try {
    const owner = await currentOwner();
    if (!owner)
      return fail("Abre Ajustes para iniciar tu espacio de trabajo.", 403);
    const account = await (action.action === "connect"
      ? claimPilot(owner, service)
      : getPilotAccount(owner, service));
    if (!account)
      return fail(`${label} pertenece a otro espacio de trabajo.`, 403);
    let attempt: PilotAttempt | undefined;
    switch (action.action) {
      case "connect":
        if (!(await checkPilot(owner, true, service)))
          attempt = await call<PilotAttempt>("/login/start");
        else if (service === "codex") await choosePrimaryPilot(owner, service);
        break;
      case "attach":
        if (!(await checkPilot(owner, true, service)))
          return fail("La sesión todavía requiere autorización.", 409);
        if (service === "codex") await choosePrimaryPilot(owner, service);
        break;
      case "primary":
        if (!account.attached || !account.verified)
          return fail(`Comprueba la conexión de ${label}.`, 409);
        await choosePrimaryPilot(owner, service);
        break;
      case "check":
        await checkPilot(owner, false, service);
        break;
      case "cancel":
        attempt = await call<PilotAttempt>("/login/cancel", { id: action.id });
        break;
      case "confirm":
        attempt = await call<PilotAttempt>("/login/confirm", {
          id: action.id,
          code: action.code,
        });
        break;
      case "rename":
        await database().query(
          "UPDATE vokai_agent_pilot SET name=$2 WHERE owner_id=$1 AND provider=$3 AND attached",
          [owner, action.name, service],
        );
        break;
      case "quota":
        if (!account.attached || !account.verified)
          return fail("Comprueba la conexión de Antigravity.", 409);
        return result({ quota: await call<PilotQuota>("/quota") });
      case "preference":
        if (!account.attached)
          return fail(`Conecta ${label} para elegir el modo.`, 409);
        await database().query(
          "UPDATE vokai_agent_pilot SET reasoning_mode=$2 WHERE owner_id=$1 AND provider=$3 AND attached",
          [owner, action.mode, service],
        );
        break;
      case "disconnect":
        await database().query(
          "UPDATE vokai_agent_pilot SET attached=false, verified=false, primary_agent=false, allow_local_alternative=false WHERE owner_id=$1 AND provider=$2",
          [owner, service],
        );
        await call("/interrupt");
        break;
    }
    return result({
      account: await getPilotAccount(owner, service),
      attempt,
      active: (await activePilotService(owner)) ?? null,
    });
  } catch (error) {
    if (error instanceof PilotBusyError) return fail(error.message, 409);
    if (error instanceof AgentFailure) return fail(error.message, 503);
    return fail("No se pudo actualizar la conexión.", 503);
  }
}
