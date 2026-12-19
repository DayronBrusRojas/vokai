import { pinQueuedJob } from "../../../src/modules/agent-connections/server";
import { preferencesFor } from "../../../src/modules/preferences/server";
import { z } from "zod";
import { pilotLanguageModel } from "../../../src/agents/pilot";
import {
  AgentFailure,
  agentFailureHttpStatus,
} from "../../../src/domain/agent-runtime";
import { createDeckSchema } from "../../../src/domain/decks";
import { candidateKey, isUsable } from "../../../src/domain/document";
import { getAnalysis } from "../../../src/storage/analysis";
import {
  currentOwner,
  fail,
  sameSiteWrite,
  serviceFailure,
} from "../../../src/http/session";
import {
  createEmptyDeck,
  enqueue,
  listDecks,
} from "../../../src/storage/decks";
import { maxPastedCharacters } from "../../../src/domain/contracts";
import { maxReadingFileBytes } from "../../../src/domain/reading";
import { importReadingFile } from "../../../src/workflow/reading-files";

export async function GET() {
  const owner = await currentOwner();
  if (!owner) return fail("Inicia sesión.", 401);
  try {
    return Response.json(await listDecks(owner));
  } catch (error) {
    return serviceFailure(error);
  }
}

export async function POST(request: Request) {
  const owner = await currentOwner();
  if (!owner) return fail("Inicia sesión.", 401);
  if (!sameSiteWrite(request)) return fail("Solicitud externa rechazada.", 403);
  let body;
  if (request.headers.get("content-type")?.startsWith("multipart/form-data")) {
    const length = Number(request.headers.get("content-length"));
    if (!length || length > maxReadingFileBytes + 20_000)
      return fail("Selecciona un documento de hasta 8 MB.", 413);
    try {
      const fields = await request.formData();
      const file = fields.get("file");
      const options = fields.get("options");
      if (
        !(file instanceof File) ||
        file.size > maxReadingFileBytes ||
        typeof options !== "string"
      )
        return fail("Selecciona un documento compatible.");
      const metadata = JSON.parse(options);
      if (!metadata || typeof metadata !== "object" || Array.isArray(metadata))
        return fail("Revisa las preferencias del mazo.");

      await pilotLanguageModel(owner);
      const chapter = await importReadingFile(
        file.name,
        Buffer.from(await file.arrayBuffer()),
        AbortSignal.any([request.signal, AbortSignal.timeout(30_000)]),
      );
      const available = chapter.chapters
        .flatMap(({ paragraphs }) => paragraphs)
        .join("\n\n");
      const text = available.slice(0, maxPastedCharacters).trimEnd();
      body = {
        ...metadata,
        title: metadata.title || chapter.title.slice(0, 100),
        source: { kind: "text", text },
      };
    } catch (error) {
      if (error instanceof AgentFailure)
        return fail(
          error.message,
          agentFailureHttpStatus(error.kind),
          error.kind,
        );
      return fail(
        "No pudimos extraer texto del documento. Comprueba el formato o pega un fragmento.",
        422,
      );
    }
  } else {
    body = await request.json().catch(() => null);
  }
  if (body?.kind === "empty") {
    const empty = z
      .object({ requestId: z.uuid(), title: z.string().trim().min(1).max(100) })
      .safeParse(body);
    if (!empty.success) return fail("Escribe un nombre para el mazo.");
    try {
      const { requestId, title } = empty.data;
      return Response.json(
        {
          id: await createEmptyDeck(
            owner,
            requestId,
            title,
            (await preferencesFor(owner)).voice,
          ),
        },
        { status: 201 },
      );
    } catch (error) {
      return serviceFailure(error);
    }
  }
  const parsed = createDeckSchema.safeParse(body);
  if (!parsed.success)
    return fail("Revisa el título, el texto y la cantidad de tarjetas.");
  try {
    const target = z
      .uuid()
      .nullable()
      .safeParse(body?.targetDeckId ?? null);
    if (!target.success) return fail("Selecciona un mazo de destino válido.");

    const data = parsed.data;
    if (body.voice === undefined)
      data.voice = (await preferencesFor(owner)).voice;
    await pilotLanguageModel(owner);
    if (data.source.kind === "url") {
      if (process.env.VOKAI_DISABLE_URLS === "1")
        return fail(
          "La generación por URL está deshabilitada. Usa Texto pegado.",
          403,
        );
      const analysis = data.analysisId
        ? await getAnalysis(owner, data.analysisId)
        : undefined;
      const requestedUrl = new URL(data.source.url);
      if (requestedUrl.username || requestedUrl.password || requestedUrl.port)
        return fail(
          "Usa una URL pública sin credenciales ni puerto adicional.",
        );
      requestedUrl.hash = "";
      if (
        data.automaticSource &&
        !data.analysisId &&
        !data.selectedCandidates
      ) {
        data.source.url = requestedUrl.href;
        const id = await enqueue(owner, data, target.data);
        if (id) await pinQueuedJob(owner, id, "automatic_deck");
        return id
          ? Response.json({ id }, { status: 202 })
          : fail("Mazo de destino no disponible.", 409);
      }
      if (
        !analysis?.result ||
        !isUsable(analysis.result.state) ||
        analysis.level !== data.level ||
        analysis.url !== requestedUrl.href
      ) {
        return fail(
          "Analiza y confirma la URL para este nivel antes de generar.",
          409,
        );
      }
      const keys = new Set(analysis.result.candidates.map(candidateKey));
      const selected = new Set(data.selectedCandidates ?? keys);
      if ([...selected].some((key) => !keys.has(key)))
        return fail("La selección no corresponde al análisis.", 409);
      if (data.maxCards > selected.size)
        return fail("La cantidad supera los candidatos seleccionados.", 409);
      if (data.selectedCandidates) data.selectedCandidates = [...selected];
    } else if (data.analysisId || data.selectedCandidates) {
      return fail(
        "La selección de candidatos solo está disponible para una URL analizada.",
      );
    }
    const id = await enqueue(owner, data, target.data);
    if (id) await pinQueuedJob(owner, id, "automatic_deck");
    return id
      ? Response.json({ id }, { status: 202 })
      : fail("Mazo de destino no disponible.", 409);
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
