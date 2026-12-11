import { z } from "zod";
import {
  currentOwner,
  fail,
  sameSiteWrite,
  serviceFailure,
} from "../../../../src/http/session";
import {
  getReading,
  saveReadingPosition,
} from "../../../../src/storage/readings";

type Context = { params: Promise<{ id: string }> };
const position = z.object({
  chapter: z.number().int().min(0).max(500),
  paragraph: z.number().int().min(0),
  offset: z.number().int().min(0),
  fraction: z.number().min(0).max(1),
  version: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  activeMs: z.number().int().min(0).max(60000).optional(),
});

export async function GET(request: Request, { params }: Context) {
  const owner = await currentOwner(),
    { id } = await params;
  if (!owner || !z.uuid().safeParse(id).success)
    return fail("Lectura no encontrada.", 404);
  const raw = new URL(request.url).searchParams.get("chapter");
  const chapter = raw === null ? undefined : Number(raw);
  if (
    chapter !== undefined &&
    (!Number.isInteger(chapter) || chapter < 0 || chapter > 500)
  )
    return fail("Capítulo no válido.");
  try {
    const reading = await getReading(owner, id, chapter);
    return reading
      ? Response.json(reading, {
          headers: { "Cache-Control": "private, no-store" },
        })
      : fail("Lectura no encontrada.", 404);
  } catch (error) {
    return serviceFailure(error);
  }
}

export async function PATCH(request: Request, { params }: Context) {
  if (!sameSiteWrite(request)) return fail("Solicitud externa rechazada.", 403);
  const owner = await currentOwner(),
    { id } = await params;
  const parsed = position.safeParse(await request.json().catch(() => null));
  if (!owner || !z.uuid().safeParse(id).success || !parsed.success)
    return fail("Posición no válida.");
  try {
    return (await saveReadingPosition(owner, id, parsed.data))
      ? Response.json({ ok: true })
      : fail("Posición no encontrada.", 404);
  } catch (error) {
    return serviceFailure(error);
  }
}
