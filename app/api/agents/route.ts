import { pilotRequestAllowed } from "../../../src/agents/pilot";
import { PilotBusyError } from "../../../src/agents/pilot-service";
import { AgentFailure } from "../../../src/domain/agent-runtime";
import { currentOwner, fail } from "../../../src/http/session";
import {
  agentActionSchema,
  agentsView,
  ConnectionError,
  runAgentAction,
} from "../../../src/modules/agent-connections/server";

function result(data: unknown) {
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request) {
  const owner = await currentOwner();
  if (!owner) return fail("Inicia sesión.", 401);
  if (!pilotRequestAllowed(request))
    return result({
      enabled: false,
      connections: [],
      available: [],
      routes: [],
    });
  try {
    return result(await agentsView(owner));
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
  const parsed = agentActionSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) return fail("Revisa los datos de la conexión.");
  const owner = await currentOwner();
  if (!owner)
    return fail("Abre Ajustes para iniciar tu espacio de trabajo.", 403);
  try {
    const outcome = await runAgentAction(owner, parsed.data);
    return result({ ...outcome, ...(await agentsView(owner)) });
  } catch (error) {
    if (error instanceof ConnectionError)
      return fail(error.message, error.status);
    if (error instanceof PilotBusyError) return fail(error.message, 409);
    if (error instanceof AgentFailure) return fail(error.message, 503);
    return fail("No se pudo actualizar la conexión.", 503);
  }
}
