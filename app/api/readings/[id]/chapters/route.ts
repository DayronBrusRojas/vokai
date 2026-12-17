import { z } from "zod";
import {
  currentOwner,
  fail,
  sameSiteWrite,
  serviceFailure,
} from "../../../../../src/http/session";
import {
  appendNextReadingChapter,
  applyReadingNovel,
  getReadingChaptersMeta,
  mergeReadingTocChapters,
  saveLoadedReadingChapter,
} from "../../../../../src/storage/readings";
import {
  discoverWebToc,
  loadWebChapter,
  refreshWebNovel,
} from "../../../../../src/workflow/web-series";

type Context = { params: Promise<{ id: string }> };

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("load"),
    chapterIndex: z.number().int().min(0).max(499),
  }),
  z.object({
    action: z.literal("next"),
    fromChapter: z.number().int().min(0).max(499),
  }),
  z.object({
    action: z.literal("refresh-novel"),
    tocUrl: z
      .string()
      .max(2048)
      .pipe(z.url({ protocol: /^https$/ }))
      .optional(),
  }),
  z.object({
    action: z.literal("discover-toc"),
    tocUrl: z
      .string()
      .max(2048)
      .pipe(z.url({ protocol: /^https$/ }))
      .optional(),
  }),
]);

export async function POST(request: Request, { params }: Context) {
  if (!sameSiteWrite(request)) return fail("Solicitud externa rechazada.", 403);
  const owner = await currentOwner();
  const { id } = await params;
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!owner || !z.uuid().safeParse(id).success || !parsed.success) {
    return fail("Solicitud de capítulo no válida.");
  }

  try {
    const reading = await getReadingChaptersMeta(owner, id);
    if (!reading) return fail("Lectura no encontrada.", 404);
    const signal = AbortSignal.any([
      request.signal,
      AbortSignal.timeout(20_000),
    ]);

    if (parsed.data.action === "load") {
      const target = reading.chapters[parsed.data.chapterIndex];
      if (!target) return fail("Capítulo no encontrado.", 404);
      if (target.loaded !== false && target.paragraphs.length > 0) {
        return Response.json({
          chapterIndex: parsed.data.chapterIndex,
          chapter: target,
          chapters: reading.chapters.map((c) => ({
            title: c.title,
            count: c.paragraphs.length,
            ...(c.url ? { url: c.url } : {}),
            loaded: c.loaded !== false,
          })),
        });
      }
      if (!target.url) {
        return fail("Este capítulo no tiene una URL descargable.", 422);
      }
      const loaded = await loadWebChapter(target.url, signal);
      const saved = await saveLoadedReadingChapter(
        owner,
        id,
        parsed.data.chapterIndex,
        loaded.chapter,
        loaded.warnings,
      );
      if (!saved) return fail("No se pudo guardar el capítulo.", 404);
      return Response.json(saved);
    }

    if (parsed.data.action === "next") {
      const current = reading.chapters[parsed.data.fromChapter];
      if (!current) return fail("Capítulo actual no encontrado.", 404);

      // If the next index already exists in the TOC list, load it if unloaded
      const nextIdx = parsed.data.fromChapter + 1;
      if (nextIdx < reading.chapters.length) {
        const nextExisting = reading.chapters[nextIdx];
        if (
          nextExisting.loaded !== false &&
          nextExisting.paragraphs.length > 0
        ) {
          return Response.json({
            chapterIndex: nextIdx,
            chapter: nextExisting,
            chapters: reading.chapters.map((c) => ({
              title: c.title,
              count: c.paragraphs.length,
              ...(c.url ? { url: c.url } : {}),
              loaded: c.loaded !== false,
            })),
          });
        }
        if (nextExisting.url) {
          const loaded = await loadWebChapter(nextExisting.url, signal);
          const saved = await saveLoadedReadingChapter(
            owner,
            id,
            nextIdx,
            loaded.chapter,
            loaded.warnings,
          );
          if (!saved)
            return fail("No se pudo cargar el siguiente capítulo.", 404);
          return Response.json(saved);
        }
      }

      if (!current.nextUrl) {
        return fail(
          "No encontramos un enlace al siguiente capítulo en esta página.",
          404,
        );
      }

      const loaded = await loadWebChapter(current.nextUrl, signal);
      const appended = await appendNextReadingChapter(
        owner,
        id,
        loaded.chapter,
        loaded.warnings,
      );
      if (!appended) return fail("Lectura no encontrada.", 404);
      if ("limitReached" in appended) {
        return fail("Se alcanzó el límite de 500 capítulos por lectura.", 422);
      }
      return Response.json(appended, { status: 201 });
    }

    if (parsed.data.action === "refresh-novel") {
      // Re-discovers title and cover from the novel index page (or a chapter page).
      const tocUrl =
        parsed.data.tocUrl ??
        reading.metadata.series?.tocUrl ??
        reading.chapters.find((c) => c.tocUrl)?.tocUrl;
      const chapterUrl =
        reading.chapters.find((c) => c.url)?.url ??
        reading.source_url ??
        undefined;
      const detected = await refreshWebNovel({ tocUrl, chapterUrl }, signal, {
        reuseCover: reading.metadata.novel?.cover,
      });
      const saved = await applyReadingNovel(owner, id, detected.novel);
      if (!saved) return fail("Lectura no encontrada.", 404);
      return Response.json({ ...saved, warnings: detected.warnings });
    }

    // discover-toc
    const tocUrl =
      parsed.data.tocUrl ??
      reading.metadata.series?.tocUrl ??
      reading.chapters.find((c) => c.tocUrl)?.tocUrl;
    if (!tocUrl) {
      return fail("Esta lectura no tiene un enlace de índice detectado.", 404);
    }
    const discovered = await discoverWebToc(tocUrl, signal);
    if (discovered.chapters.length < 2) {
      return fail(
        "No se encontraron múltiples capítulos en la página de índice.",
        422,
      );
    }
    const merged = await mergeReadingTocChapters(
      owner,
      id,
      discovered.chapters,
      discovered.sourceUrl,
    );
    if (!merged) return fail("Lectura no encontrada.", 404);
    return Response.json(merged);
  } catch (error) {
    const msg = error instanceof Error ? error.message : "";
    if (msg && !/database|postgres|connect/i.test(msg)) {
      return fail(msg, 422);
    }
    return serviceFailure(error);
  }
}
