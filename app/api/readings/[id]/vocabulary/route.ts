import { z } from "zod";
import { pilotLanguageModel } from "../../../../../src/agents/pilot";
import { AgentFailure } from "../../../../../src/domain/agent-runtime";
import { voiceIdSchema } from "../../../../../src/domain/decks";
import {
  locationSchema,
  readerLookupOutcomeSchema,
} from "../../../../../src/domain/reading";
import { mediaResponse } from "../../../../../src/http/media-response";
import {
  currentOwner,
  fail,
  sameSiteWrite,
  serviceFailure,
} from "../../../../../src/http/session";
import { preferencesFor } from "../../../../../src/modules/preferences/server";
import { translatePassage } from "../../../../../src/modules/selection-meaning/server";
import { readMedia } from "../../../../../src/storage/media";
import { readerPreparationStatus } from "../../../../../src/storage/reader-preparation";
import {
  audioForVoice,
  lookupForAudio,
  prepareReadingDeck,
} from "../../../../../src/storage/readings";
import {
  executeVocabularyLookup,
  mutateVocabularyTerm,
  recordLookupMeasurement,
  resolveVocabularyAudio,
} from "../../../../../src/workflow/reading-vocabulary";

type Context = { params: Promise<{ id: string }> };

const action = z.discriminatedUnion("action", [
  locationSchema.extend({
    action: z.literal("lookup"),
    specific: z.boolean().optional(),
    /** Who resolves a contextual ("specific") lookup: the connected agent or Vokai's local translator. */
    engine: z.enum(["auto", "agent", "local"]).optional(),
  }),
  z.object({
    action: z.literal("translate"),
    chapter: z.number().int().min(0).max(499),
    paragraph: z.number().int().min(0),
    start: z.number().int().min(0),
    endParagraph: z.number().int().min(0),
    end: z.number().int().min(0),
    engine: z.enum(["auto", "agent", "local"]).optional(),
  }),
  z.object({
    action: z.enum(["save", "known", "remove"]),
    termId: z.uuid(),
    meaning: z.string().trim().min(1).max(140).optional(),
  }),
  z.object({
    action: z.literal("prepare"),
    requestId: z.uuid(),
    target: z.uuid().nullable(),
    termId: z.uuid().optional(),
    newDeck: z.boolean().optional(),
    voice: voiceIdSchema.optional(),
  }),
  z.object({ action: z.literal("audio"), termId: z.uuid() }),
  z.object({
    action: z.literal("lookup-metric"),
    eventId: z.uuid(),
    outcome: readerLookupOutcomeSchema,
    agentRequested: z.boolean(),
    durationMs: z.number().int().min(0).max(600_000),
  }),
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
    if (body.action === "translate") {
      const outcome = await translatePassage(
        owner,
        id,
        {
          ...body,
          engine: body.engine ?? (await preferencesFor(owner)).engine,
        },
        AbortSignal.any([request.signal, AbortSignal.timeout(60_000)]),
      );
      return outcome.ok
        ? Response.json(outcome.value)
        : fail(outcome.error, outcome.status);
    }
    if (body.action === "lookup-metric") {
      await recordLookupMeasurement({
        owner,
        readingId: id,
        eventId: body.eventId,
        outcome: body.outcome,
        agentRequested: body.agentRequested,
        durationMs: body.durationMs,
      });
      return new Response(null, { status: 204 });
    }
    if (body.action === "prepare") {
      const deck = await prepareReadingDeck(
        owner,
        id,
        body.requestId,
        body.target,
        body.voice ?? (await preferencesFor(owner)).voice,
        {
          termId: body.termId,
          newDeck: body.newDeck,
          authorize: () => pilotLanguageModel(owner),
        },
      );
      if (deck?.destinationBusy)
        return fail(
          "El mazo ya está preparando otras tarjetas. Puedes añadir este sentido cuando termine.",
          409,
        );
      return deck
        ? Response.json(deck, { status: deck.alreadyIncluded ? 200 : 202 })
        : fail(
            "Guarda de 1 a 100 sentidos distintos y elige un mazo disponible.",
            409,
          );
    }
    if (body.action === "audio") {
      const result = await resolveVocabularyAudio(owner, id, body.termId);
      return result.error
        ? fail(result.error, result.status)
        : Response.json(result.body, { status: result.status });
    }
    if (body.action !== "lookup") {
      const result = await mutateVocabularyTerm({
        owner,
        readingId: id,
        termId: body.termId,
        action: body.action,
        meaning: body.meaning,
      });
      return result.error
        ? fail(result.error, result.status)
        : Response.json(result.body, { status: result.status });
    }
    const result = await executeVocabularyLookup({
      owner,
      readingId: id,
      body,
      signal: request.signal,
    });
    return result.error
      ? fail(result.error, result.status)
      : Response.json(result.body, { status: result.status });
  } catch (error) {
    if (error instanceof AgentFailure) return fail(error.message, 409);
    return serviceFailure(error);
  }
}

export async function GET(request: Request, { params }: Context) {
  const owner = await currentOwner(),
    { id } = await params;
  const query = new URL(request.url).searchParams;
  const audio = z.uuid().safeParse(query.get("audio"));
  if (!owner || !z.uuid().safeParse(id).success)
    return fail("Audio no disponible.", 404);
  try {
    if (query.has("preparation"))
      return Response.json(await readerPreparationStatus(owner, id), {
        headers: { "Cache-Control": "private, no-store" },
      });
    if (!audio.success) return fail("Audio no disponible.", 404);
    const term = await lookupForAudio(owner, id, audio.data);
    const voice = voiceIdSchema.safeParse(query.get("voice")).data;
    const key = term && (voice ? audioForVoice(term, voice) : term.audio_key);
    const media = key ? await readMedia(key) : undefined;
    return media
      ? mediaResponse(request, media)
      : fail("Audio no disponible.", 404);
  } catch (error) {
    return serviceFailure(error);
  }
}
