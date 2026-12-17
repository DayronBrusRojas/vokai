import { z } from "zod";
import {
  checkPilot,
  claimPilot,
  getPilotAccount,
  PilotBusyError,
  pilotCall,
  pilotRequestAllowed,
  type PilotAttempt,
  type PilotQuota,
} from "../../../src/agents/pilot";
import { AgentFailure } from "../../../src/domain/agent-runtime";
import { currentOwner, fail } from "../../../src/http/session";
import { database } from "../../../src/storage/decks";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("connect") }),
  z.object({ action: z.literal("check") }),
  z.object({ action: z.literal("attach") }),
  z.object({ action: z.literal("quota") }),
  z.object({
    action: z.literal("preference"),
    mode: z.enum(["fast", "balanced", "advanced"]),
  }),
  z.object({
    action: z.literal("rename"),
    name: z.string().trim().min(1).max(60),
  }),
  z.object({ action: z.literal("disconnect") }),
  z.object({ action: z.literal("cancel"), id: z.uuid() }),
  z.object({
    action: z.literal("confirm"),
    id: z.uuid(),
    code: z
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9_/-]{8,512}$/),
  }),
]);
function result(data: unknown) {
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request) {
  const owner = await currentOwner();
  if (!owner) return fail("Inicia sesión.", 401);
  if (!pilotRequestAllowed(request)) return result({ enabled: false });
  try {
    const account = await getPilotAccount(owner);
    if (!account) {
      const { rowCount } = await database().query(
        "SELECT 1 FROM vokai_agent_pilot WHERE provider='antigravity'",
      );
      return result({ enabled: !rowCount });
    }
    const [attempt, activity] = await Promise.all([
      pilotCall<PilotAttempt | null>("/login", "GET"),
      pilotCall<{ busy: boolean }>("/activity", "GET"),
    ]);
    return result({ enabled: true, account, attempt, busy: activity.busy });
  } catch {
    return fail("No se pudo consultar el piloto de Antigravity.", 503);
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
  try {
    const owner = await currentOwner();
    if (!owner)
      return fail("Abre Ajustes para iniciar tu espacio de trabajo.", 403);
    const account = await (action.action === "connect"
      ? claimPilot(owner)
      : getPilotAccount(owner));
    if (!account)
      return fail("El piloto pertenece a otro espacio de trabajo.", 403);
    let attempt: PilotAttempt | undefined;
    switch (action.action) {
      case "connect":
        if (!(await checkPilot(owner, true)))
          attempt = await pilotCall<PilotAttempt>("/login/start", "POST");
        break;
      case "attach":
        if (!(await checkPilot(owner, true)))
          return fail("La sesión todavía requiere autorización.", 409);
        break;
      case "check":
        await checkPilot(owner, false);
        break;
      case "cancel":
        attempt = await pilotCall<PilotAttempt>("/login/cancel", "POST", {
          id: action.id,
        });
        break;
      case "confirm":
        attempt = await pilotCall<PilotAttempt>("/login/confirm", "POST", {
          id: action.id,
          code: action.code,
        });
        break;
      case "rename":
        await database().query(
          "UPDATE vokai_agent_pilot SET name=$2 WHERE owner_id=$1 AND provider='antigravity' AND attached",
          [owner, action.name],
        );
        break;
      case "quota":
        if (!account.attached || !account.verified)
          return fail("Comprueba la conexión de Antigravity.", 409);
        return result({ quota: await pilotCall<PilotQuota>("/quota", "POST") });
      case "preference":
        if (!account.attached)
          return fail("Conecta Antigravity para elegir el modo.", 409);
        await database().query(
          "UPDATE vokai_agent_pilot SET reasoning_mode=$2 WHERE owner_id=$1 AND provider='antigravity' AND attached",
          [owner, action.mode],
        );
        break;
      case "disconnect":
        await database().query(
          "UPDATE vokai_agent_pilot SET attached=false, verified=false, primary_agent=false, allow_local_alternative=false WHERE owner_id=$1 AND provider='antigravity'",
          [owner],
        );
        await pilotCall("/interrupt", "POST");
        break;
    }
    return result({ account: await getPilotAccount(owner), attempt });
  } catch (error) {
    if (error instanceof PilotBusyError) return fail(error.message, 409);
    if (error instanceof AgentFailure) return fail(error.message, 503);
    return fail("No se pudo actualizar la conexión.", 503);
  }
}
