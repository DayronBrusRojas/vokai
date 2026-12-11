import { z } from "zod";
import { pilotLanguageModel } from "../../../../../src/agents/pilot";
import { AgentFailure } from "../../../../../src/domain/agent-runtime";
import { locationSchema } from "../../../../../src/domain/reading";
import { voiceIdSchema } from "../../../../../src/domain/decks";
import {
  currentOwner,
  fail,
  sameSiteWrite,
  serviceFailure,
} from "../../../../../src/http/session";
import {
  claimReadingLookup,
  finishReadingLookup,
  lookupForAudio,
  prepareReadingDeck,
  storeReaderAudio,
  updateReadingTerm,
} from "../../../../../src/storage/readings";
import { resolveReadingTerm } from "../../../../../src/workflow/reading-lookup";
import { renderSpeech } from "../../../../../src/providers/kokoro";
import { readMedia } from "../../../../../src/storage/media";

type Context = { params: Promise<{ id: string }> };
const action = z.discriminatedUnion("action", [
  locationSchema.extend({ action: z.literal("lookup") }),
  z.object({
    action: z.enum(["save", "known", "remove"]),
    termId: z.uuid(),
    meaning: z.string().trim().min(1).max(140).optional(),
  }),
  z.object({
    action: z.literal("prepare"),
    requestId: z.uuid(),
    target: z.uuid().nullable(),
    voice: voiceIdSchema.default("af_heart"),
  }),
  z.object({ action: z.literal("audio"), termId: z.uuid() }),
]);

export async function POST(request: Request, { params }: Context) {
  if (!sameSiteWrite(request)) return fail("Solicitud externa rechazada.", 403);
  const owner = await currentOwner(),
    { id } = await params;
  const parsed = action.safeParse(await request.json().catch(() => null));
  if (!owner || !z.uuid().safeParse(id).success || !parsed.success)
    return fail("La acción no es válida.");
  const body = parsed.data;
  try {
    if (body.action === "prepare") {
      await pilotLanguageModel(owner);
      const deck = await prepareReadingDeck(
        owner,
        id,
        body.requestId,
        body.target,
        body.voice,
      );
      return deck
        ? Response.json({ id: deck }, { status: 202 })
        : fail(
            "Guarda de 1 a 100 sentidos distintos y elige un mazo disponible.",
            409,
          );
    }
    if (body.action === "audio") {
      const term = await lookupForAudio(owner, id, body.termId);
      if (!term?.resolution) return fail("Consulta no encontrada.", 404);
      if (!term.audio_key) {
        const key = await renderSpeech(
          term.form,
          { voice: "af_heart", speed: 1 },
          AbortSignal.any([request.signal, AbortSignal.timeout(30_000)]),
          {
            targetWord: term.form,
            partOfSpeech: term.resolution.partOfSpeech,
            gloss: term.resolution.gloss,
            sourceSentence: term.quote,
          },
        );
        if (!key)
          return fail("Kokoro no pudo preparar esta pronunciación.", 422);
        await storeReaderAudio(owner, term.id, key);
      }
      return Response.json({
        url: `/api/readings/${id}/vocabulary?audio=${term.id}`,
      });
    }
    if (body.action !== "lookup") {
      const term = await updateReadingTerm(
        owner,
        id,
        body.termId,
        body.action,
        body.meaning,
      );
      return term ? Response.json(term) : fail("Consulta no encontrada.", 404);
    }
    const claimed = await claimReadingLookup(owner, id, body);
    if (!claimed)
      return fail("Selecciona una palabra o una expresión de la lectura.");
    if (claimed.term.resolution) return Response.json(claimed.term);
    if (!claimed.token)
      return Response.json({ pending: true }, { status: 202 });
    const { term, token } = claimed;
    try {
      const provider = await pilotLanguageModel(
        owner,
        { lookupId: term.id, operation: "reader_lookup" },
        "fast",
      );
      const { lookup, ipa } = await resolveReadingTerm(
        provider,
        term,
        AbortSignal.timeout(30_000),
      );
      const resolved = await finishReadingLookup(
        owner,
        term.id,
        token,
        lookup,
        ipa,
      );
      return resolved
        ? Response.json(resolved)
        : Response.json({ pending: true }, { status: 202 });
    } catch (error) {
      await finishReadingLookup(owner, term.id, token);
      if (error instanceof AgentFailure) return fail(error.message, 409);
      return fail(
        "El agente no pudo resolver este contexto. Puedes reintentar.",
        422,
      );
    }
  } catch (error) {
    if (error instanceof AgentFailure) return fail(error.message, 409);
    return serviceFailure(error);
  }
}

export async function GET(request: Request, { params }: Context) {
  const owner = await currentOwner(),
    { id } = await params;
  const audio = z
    .uuid()
    .safeParse(new URL(request.url).searchParams.get("audio"));
  if (!owner || !audio.success || !z.uuid().safeParse(id).success)
    return fail("Audio no disponible.", 404);
  try {
    const term = await lookupForAudio(owner, id, audio.data);
    const media = term?.audio_key ? await readMedia(term.audio_key) : undefined;
    return media
      ? new Response(new Uint8Array(media.data), {
          headers: {
            "Content-Type": media.type,
            "Cache-Control": "private, max-age=3600",
          },
        })
      : fail("Audio no disponible.", 404);
  } catch (error) {
    return serviceFailure(error);
  }
}
