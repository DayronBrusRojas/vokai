import { z } from "zod";
import {
  AgentFailure,
  agentFailureHttpStatus,
} from "../../../../../../src/domain/agent-runtime";
import {
  currentOwner,
  fail,
  sameSiteWrite,
  serviceFailure,
} from "../../../../../../src/http/session";
import {
  chapterTranslationSchema,
  translateChapterSlice,
} from "../../../../../../src/modules/chapter-translation/server";

/** Literary chapter translation by the connected agent, one batch per call. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!sameSiteWrite(request)) return fail("Solicitud externa rechazada.", 403);
  const owner = await currentOwner();
  const { id } = await params;
  const parsed = chapterTranslationSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!owner || !z.uuid().safeParse(id).success || !parsed.success)
    return fail("El capítulo no es válido.");
  try {
    const slice = await translateChapterSlice({
      owner,
      reading: id,
      chapter: parsed.data.chapter,
      from: parsed.data.from,
      limit: parsed.data.limit,
      translate: parsed.data.translate,
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(110_000)]),
    });
    return slice
      ? Response.json(slice, {
          headers: { "Cache-Control": "private, no-store" },
        })
      : fail("Capítulo no disponible.", 404);
  } catch (error) {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    if (error instanceof AgentFailure)
      return fail(
        error.kind === "session"
          ? "Conecta tu agente en Ajustes para traducir con contexto."
          : error.message,
        agentFailureHttpStatus(error.kind),
        error.kind,
      );
    return serviceFailure(error);
  }
}
