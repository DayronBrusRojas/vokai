import { preferencesFor } from "../../../../../src/modules/preferences/server";
import { z } from "zod";
import { AgentFailure } from "../../../../../src/domain/agent-runtime";
import {
  currentOwner,
  fail,
  sameSiteWrite,
  serviceFailure,
} from "../../../../../src/http/session";
import { prepareReaderWindow } from "../../../../../src/workflow/reader-prefetch";
import { readerTranslationUsage } from "../../../../../src/storage/reader-translation";

const windowSchema = z.object({
  chapter: z.number().int().min(0).max(499),
  paragraph: z.number().int().min(0).max(500_000),
});

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const owner = await currentOwner();
  const { id } = await params;
  if (!owner || !z.uuid().safeParse(id).success)
    return fail("Lectura no disponible.", 404);
  try {
    const usage = await readerTranslationUsage(owner, id);
    return usage
      ? Response.json(usage, {
          headers: { "Cache-Control": "private, no-store" },
        })
      : fail("Lectura no disponible.", 404);
  } catch (error) {
    return serviceFailure(error);
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!sameSiteWrite(request)) return fail("Solicitud externa rechazada.", 403);
  const owner = await currentOwner();
  const { id } = await params;
  const parsed = windowSchema.safeParse(await request.json().catch(() => null));
  if (!owner || !z.uuid().safeParse(id).success || !parsed.success)
    return fail("La posición de lectura no es válida.");
  try {
    if ((await preferencesFor(owner)).engine === "local")
      return Response.json({ prepared: 0, total: 0, added: 0, pending: false });
    const result = await prepareReaderWindow(
      { owner, reading: id, chapter: parsed.data.chapter },
      parsed.data.paragraph,
      AbortSignal.any([request.signal, AbortSignal.timeout(25_000)]),
    );
    return result
      ? Response.json(result)
      : fail("Capítulo no disponible.", 404);
  } catch (error) {
    if (error instanceof AgentFailure && error.kind === "quota")
      return fail(error.message, 429);
    if (error instanceof AgentFailure) return fail(error.message, 409);
    return serviceFailure(error);
  }
}
