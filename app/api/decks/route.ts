import { z } from "zod";
import { pilotLanguageModel } from "../../../src/agents/pilot";
import { AgentFailure } from "../../../src/domain/agent-runtime";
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

export async function GET() {
  try {
    return Response.json(await listDecks((await currentOwner(true))!));
  } catch (error) {
    return serviceFailure(error);
  }
}

export async function POST(request: Request) {
  if (!sameSiteWrite(request)) return fail("Solicitud externa rechazada.", 403);
  const body = await request.json().catch(() => null);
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
            (await currentOwner(true))!,
            requestId,
            title,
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
    const owner = (await currentOwner(true))!;
    const data = parsed.data;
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
      requestedUrl.hash = "";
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
    return id
      ? Response.json({ id }, { status: 202 })
      : fail("Mazo de destino no disponible.", 409);
  } catch (error) {
    if (error instanceof AgentFailure) return fail(error.message, 409);
    return serviceFailure(error);
  }
}
