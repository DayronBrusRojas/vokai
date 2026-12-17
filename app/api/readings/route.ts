import { z } from "zod";
import {
  currentOwner,
  fail,
  sameSiteWrite,
  serviceFailure,
} from "../../../src/http/session";
import { queueAnalysis } from "../../../src/storage/analysis";
import {
  createReading,
  readingExists,
  listReadings,
} from "../../../src/storage/readings";
import {
  maxReadingCharacters,
  maxReadingFileBytes,
  readingFileFormat,
  readingMetadata,
} from "../../../src/domain/reading";
import {
  importReadingFile,
  readingFileId,
  textChapter,
} from "../../../src/workflow/reading-files";
import { importWebSeries } from "../../../src/workflow/web-series";

const source = z.union([
  z.object({
    kind: z.literal("url"),
    url: z
      .string()
      .max(2048)
      .pipe(z.url({ protocol: /^https$/ })),
  }),
  z.object({
    kind: z.literal("text"),
    title: z.string().trim().min(1).max(200),
    text: z.string().trim().min(20).max(maxReadingCharacters),
  }),
]);

export async function GET() {
  const owner = await currentOwner();
  if (!owner) return fail("Inicia sesión.", 401);
  try {
    return Response.json(await listReadings(owner), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return serviceFailure(error);
  }
}

export async function POST(request: Request) {
  const owner = await currentOwner();
  if (!owner) return fail("Inicia sesión.", 401);
  const importStartedAt = new Date();
  if (!sameSiteWrite(request)) return fail("Solicitud externa rechazada.", 403);
  const length = Number(request.headers.get("content-length"));
  if (length > maxReadingFileBytes + 20_000)
    return fail("El archivo supera los 8 MB.", 413);

  try {
    if (
      request.headers.get("content-type")?.startsWith("multipart/form-data")
    ) {
      if (!length) return fail("El archivo debe incluir su tamaño.", 411);
      const data = await request.formData().catch(() => null);
      const file = data?.get("file");
      if (
        !(file instanceof File) ||
        !file.size ||
        file.size > maxReadingFileBytes
      )
        return fail("Selecciona un archivo de hasta 8 MB.");
      const format = readingFileFormat(file.name);
      if (!format)
        return fail("Importa un archivo EPUB, PDF, DOCX o TXT.", 422);
      const bytes = Buffer.from(await file.arrayBuffer());
      const id =
        data?.get("copy") === "yes" ? undefined : readingFileId(format, bytes);
      if (id && (await readingExists(owner, id)))
        return Response.json({ id, duplicate: true });
      let reading;
      try {
        reading = await importReadingFile(
          file.name,
          bytes,
          AbortSignal.any([request.signal, AbortSignal.timeout(30_000)]),
        );
      } catch (error) {
        const msg = error instanceof Error ? error.message : "";
        return fail(
          /^(El archivo|El documento|Importa|El límite)/u.test(msg)
            ? msg
            : "No pudimos leer el documento. Comprueba que sea compatible y que el texto esté disponible.",
          422,
        );
      }
      const title = z
        .string()
        .trim()
        .min(1)
        .max(200)
        .safeParse(data?.get("title"));
      const saved = await createReading(owner, {
        ...reading,
        id,
        importStartedAt,
        title: title.success ? title.data : reading.title,
      });
      return Response.json(
        { id: saved.id, duplicate: !saved.created },
        { status: saved.created ? 201 : 200 },
      );
    }
    const parsed = source.safeParse(await request.json().catch(() => null));
    if (!parsed.success)
      return fail(
        "Escribe un título y el texto, o introduce una URL HTTPS pública.",
      );
    if ("text" in parsed.data) {
      const { title, text } = parsed.data;
      const chapters = [textChapter(title, text)];
      return Response.json(
        {
          id: (
            await createReading(owner, {
              title,
              importStartedAt,
              chapters,
              format: "text",
              metadata: readingMetadata(chapters),
            })
          ).id,
        },
        { status: 201 },
      );
    }
    if (process.env.VOKAI_DISABLE_URLS === "1")
      return fail(
        "Las URL están desactivadas. Pega el texto o importa un archivo.",
        403,
      );
    const url = new URL(parsed.data.url);
    if (url.username || url.password || url.port)
      return fail("Usa una URL HTTPS sin credenciales ni puerto adicional.");
    url.hash = "";
    try {
      const series = await importWebSeries(
        url.href,
        AbortSignal.any([request.signal, AbortSignal.timeout(25_000)]),
      );
      const saved = await createReading(owner, {
        title: series.title,
        author: series.author,
        importStartedAt,
        format: "url",
        sourceUrl: series.sourceUrl,
        chapters: series.chapters,
        metadata: series.metadata,
        initialChapter: series.initialChapter,
      });
      return Response.json(
        {
          id: saved.id,
          chapters: series.chapters.length,
          initialChapter: series.initialChapter,
        },
        { status: 201 },
      );
    } catch (error) {
      const msg = error instanceof Error ? error.message : "";
      if (msg) return fail(msg, 422);
      const analysisId = await queueAnalysis(
        owner,
        url.href,
        "B2",
        true,
        "reader",
      );
      if (!analysisId)
        return fail("Ya tienes otra importación o un análisis en curso.", 409);
      return Response.json(
        {
          id: (
            await createReading(owner, {
              title: url.hostname,
              importStartedAt,
              format: "url",
              sourceUrl: url.href,
              analysisId,
            })
          ).id,
        },
        { status: 202 },
      );
    }
  } catch (error) {
    return serviceFailure(error);
  }
}
