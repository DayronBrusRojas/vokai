import { z } from "zod";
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

/** Whole-chapter Spanish translation with the local model, in slices. */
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
      budgetMs: 12_000,
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(40_000)]),
    });
    return slice
      ? Response.json(slice, {
          headers: { "Cache-Control": "private, no-store" },
        })
      : fail("Capítulo no disponible.", 404);
  } catch (error) {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    return serviceFailure(error);
  }
}
