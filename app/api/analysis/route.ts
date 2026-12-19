import { z } from "zod";
import { pilotLanguageModel } from "../../../src/agents/pilot";
import {
  AgentFailure,
  agentFailureHttpStatus,
} from "../../../src/domain/agent-runtime";
import { requestSchema } from "../../../src/domain/contracts";
import {
  currentOwner,
  fail,
  sameSiteWrite,
  serviceFailure,
} from "../../../src/http/session";
import { getAnalysis, queueAnalysis } from "../../../src/storage/analysis";

const input = z.object({
  url: z
    .string()
    .trim()
    .pipe(z.url({ protocol: /^https$/ }).max(2048)),
  level: requestSchema.shape.level,
  refresh: z.boolean().optional(),
});

export async function POST(request: Request) {
  const owner = await currentOwner();
  if (!owner) return fail("Inicia sesión.", 401);
  if (!sameSiteWrite(request)) return fail("Solicitud externa rechazada.", 403);
  if (process.env.VOKAI_DISABLE_URLS === "1")
    return fail(
      "El análisis por URL está deshabilitado. Usa Texto pegado.",
      403,
    );
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return fail("Introduce una URL pública que empiece por https://.");
  const url = new URL(parsed.data.url);
  if (url.username || url.password || url.port)
    return fail("Usa una URL HTTPS sin credenciales ni puerto adicional.");
  url.hash = "";
  try {
    await pilotLanguageModel(owner);
    const id = await queueAnalysis(
      owner,
      url.href,
      parsed.data.level,
      parsed.data.refresh,
    );
    return id
      ? Response.json({ id }, { status: 202 })
      : fail("Ya hay otro análisis en curso en este espacio.", 409);
  } catch (error) {
    if (error instanceof AgentFailure)
      return fail(
        error.message,
        agentFailureHttpStatus(error.kind),
        error.kind,
      );
    return serviceFailure(error);
  }
}

export async function GET(request: Request) {
  const id = z.uuid().safeParse(new URL(request.url).searchParams.get("id"));
  const owner = await currentOwner();
  if (!id.success || !owner) return fail("Análisis no encontrado.", 404);
  try {
    const analysis = await getAnalysis(owner, id.data, true);
    return analysis
      ? Response.json(analysis)
      : fail("Análisis no encontrado.", 404);
  } catch (error) {
    return serviceFailure(error);
  }
}
