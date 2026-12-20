import { preferencesFor } from "../../../../../src/modules/preferences/server";
import { z } from "zod";
import {
  pilotEnabled,
  pilotLanguageModel,
} from "../../../../../src/agents/pilot";
import { AgentFailure } from "../../../../../src/domain/agent-runtime";
import { resolveWordInContext } from "../../../../../src/domain/english-dictionary";
import {
  locationSchema,
  readerLookupOutcomeSchema,
} from "../../../../../src/domain/reading";
import { createPostgresDictionaryStore } from "../../../../../src/storage/dictionary";
import { database } from "../../../../../src/storage/decks";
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
  audioForVoice,
  prepareReadingDeck,
  setLookupSentenceTranslation,
  updateReadingTerm,
} from "../../../../../src/storage/readings";
import { translateEnglishToSpanish } from "../../../../../src/providers/local-translator";
import {
  cachedTranslation,
  resolveTermFromTranslation,
} from "../../../../../src/workflow/contextual-lookup";
import { resolveReadingTerm } from "../../../../../src/workflow/reading-lookup";
import { readMedia } from "../../../../../src/storage/media";
import { mediaResponse } from "../../../../../src/http/media-response";
import { translatePassage } from "../../../../../src/modules/selection-meaning/server";
import {
  readPreparedSentence,
  recordReaderCacheEvent,
} from "../../../../../src/storage/reader-translation";
import { prepareReaderWindow } from "../../../../../src/workflow/reader-prefetch";
import { alignedResolution } from "../../../../../src/domain/reader-translation";
import { resolveWordPhonetics } from "../../../../../src/domain/phonetics";
import {
  enqueueReaderAudio,
  readerPreparationStatus,
} from "../../../../../src/storage/reader-preparation";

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
      await database().query(
        `INSERT INTO vokai_reader_lookup_measurement(owner_id,reading_id,id,outcome,agent_requested,duration_ms)
         SELECT owner_id,id,$3,$4,$5,$6 FROM vokai_reading WHERE owner_id=$1 AND id=$2
         ON CONFLICT DO NOTHING`,
        [
          owner,
          id,
          body.eventId,
          body.outcome,
          body.agentRequested,
          body.durationMs,
        ],
      );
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
      const term = await lookupForAudio(owner, id, body.termId);
      if (!term?.resolution) return fail("Consulta no encontrada.", 404);
      const { voice } = await preferencesFor(owner, `reading:${id}`);
      if (!audioForVoice(term, voice)) {
        if (term.audio_voice === voice && term.audio_failed)
          return fail("Kokoro no pudo preparar esta pronunciación.", 422);
        if (!term.audio_priority || term.audio_voice !== voice)
          await enqueueReaderAudio(owner, id, term.id, voice);
        return Response.json({ pending: true }, { status: 202 });
      }
      return Response.json({
        url: `/api/readings/${id}/vocabulary?audio=${term.id}&voice=${voice}`,
      });
    }
    if (body.action !== "lookup") {
      const term = await updateReadingTerm(
        owner,
        id,
        body.termId,
        body.action,
        body.meaning,
        body.action === "save"
          ? (await preferencesFor(owner, `reading:${id}`)).voice
          : undefined,
      );
      if (!term) return fail("Consulta no encontrada.", 404);
      // A saved word becomes a card: keep the real translation of its sentence
      // instead of the dictionary placeholder, so the card preserves its context.
      if (
        body.action === "save" &&
        term.resolution?.translation.startsWith("Sentido en contexto:")
      ) {
        const translation = await cachedTranslation(
          translateEnglishToSpanish,
          term.quote,
          AbortSignal.timeout(15_000),
        ).catch(() => "");
        if (translation) {
          await setLookupSentenceTranslation(owner, id, term.id, translation);
          term.resolution = { ...term.resolution, translation };
        }
      }
      return Response.json(term);
    }
    const claimed = await claimReadingLookup(
      owner,
      id,
      body,
      Boolean(body.specific),
    );
    if (!claimed)
      return fail("Selecciona una palabra o una expresión de la lectura.");
    if (claimed.term.resolution && !body.specific) {
      await recordReaderCacheEvent(owner, id).catch(() => {});
      return Response.json({
        ...claimed.term,
        lookupOutcome: "cached_meaning",
      });
    }
    if (!claimed.token) {
      await recordReaderCacheEvent(owner, id, true).catch(() => {});
      return Response.json({ pending: true }, { status: 202 });
    }
    const { term, token } = claimed;
    const scope = { owner, reading: id, chapter: body.chapter };
    let agentRequested = false;
    try {
      if (!body.specific) {
        let sentence = await readPreparedSentence(scope, body);
        if (sentence) await recordReaderCacheEvent(owner, id).catch(() => {});
        const alignment =
          sentence?.text === term.quote && sentence.start === term.offset
            ? alignedResolution(sentence, sentence.result, body)
            : undefined;
        if (alignment) {
          const pronunciation = resolveWordPhonetics({
            word: term.form,
            lemma: alignment.lemma,
            partOfSpeech: alignment.partOfSpeech,
            gloss: alignment.gloss,
            evidenceText: term.quote,
            targetOffset: term.start - term.offset,
            targetEnd: term.end - term.offset,
            accent: "en-US",
          });
          const ready = await finishReadingLookup(
            owner,
            term.id,
            token,
            { ...alignment, source: "prepared" },
            pronunciation.ipa !== "No disponible"
              ? pronunciation.ipa
              : undefined,
          );
          if (ready?.resolution)
            return Response.json({
              ...ready,
              lookupOutcome: "prepared_meaning",
              agentRequested,
            });
        }

        // Instant contextual English-Spanish dictionary lookup (works offline / without external agent)
        const dictResult = await resolveWordInContext(
          {
            form: term.form,
            sentence: term.quote,
            targetStart: term.start - term.offset,
            targetEnd: term.end - term.offset,
            sentenceTranslation: sentence?.result.translation ?? null,
          },
          createPostgresDictionaryStore(),
        );
        if (dictResult) {
          const enrichedResolution = {
            ...dictResult.resolution,
            source: "dictionary" as const,
            dictionarySenses: dictResult.allSenses.map((s) => ({
              partOfSpeech: s.partOfSpeech,
              meaning: s.meanings.slice(0, 2).join(", ").slice(0, 140),
              gloss: s.gloss.slice(0, 220),
            })),
          };
          const ready = await finishReadingLookup(
            owner,
            term.id,
            token,
            enrichedResolution,
            dictResult.ipa,
          );
          if (ready?.resolution)
            return Response.json({
              ...ready,
              lookupOutcome: "dictionary_meaning",
              agentRequested: false,
            });
        }

        // Fallback to connected agent if word wasn't found in local dictionary
        let pending = false;
        if (
          !sentence &&
          pilotEnabled() &&
          (await preferencesFor(owner)).engine !== "local"
        ) {
          const progress = await prepareReaderWindow(
            scope,
            body.paragraph,
            AbortSignal.any([request.signal, AbortSignal.timeout(16_000)]),
            body.start,
          );
          pending = Boolean(progress?.pending);
          agentRequested = Boolean(
            progress && "agentRequested" in progress && progress.agentRequested,
          );
          sentence = await readPreparedSentence(scope, body);
        }
        const fallbackAlignment =
          sentence?.text === term.quote && sentence.start === term.offset
            ? alignedResolution(sentence, sentence.result, body)
            : undefined;
        const pronunciation = fallbackAlignment
          ? resolveWordPhonetics({
              word: term.form,
              lemma: fallbackAlignment.lemma,
              partOfSpeech: fallbackAlignment.partOfSpeech,
              gloss: fallbackAlignment.gloss,
              evidenceText: term.quote,
              targetOffset: term.start - term.offset,
              targetEnd: term.end - term.offset,
              accent: "en-US",
            })
          : undefined;
        const ready = await finishReadingLookup(
          owner,
          term.id,
          token,
          fallbackAlignment
            ? { ...fallbackAlignment, source: "prepared" }
            : undefined,
          pronunciation?.ipa,
        );
        if (ready?.resolution)
          return Response.json({
            ...ready,
            lookupOutcome: agentRequested
              ? "agent_meaning"
              : "prepared_meaning",
            agentRequested,
          });
        if (sentence)
          return Response.json({
            sentenceTranslation: sentence.result.translation,
            agentRequested,
          });
        return pending
          ? Response.json({ pending: true, agentRequested }, { status: 202 })
          : Response.json({ sentenceTranslation: null, agentRequested });
      }
      // Contextual meaning: the connected agent when available and allowed,
      // otherwise Vokai's local neural translator, which always runs on the server.
      const engine = body.engine ?? (await preferencesFor(owner)).engine;
      if (engine !== "local" && pilotEnabled()) {
        try {
          const provider = await pilotLanguageModel(owner, {
            lookupId: term.id,
            operation: "reader_lookup",
          });
          agentRequested = true;
          const { lookup, ipa } = await resolveReadingTerm(
            provider,
            term,
            AbortSignal.timeout(30_000),
          );
          const resolved = await finishReadingLookup(
            owner,
            term.id,
            token,
            { ...lookup, source: "agent" },
            ipa,
          );
          return resolved
            ? Response.json({
                ...resolved,
                lookupOutcome: "agent_meaning",
                agentRequested,
              })
            : Response.json({ pending: true, agentRequested }, { status: 202 });
        } catch (error) {
          if (engine === "agent") throw error;
        }
      }
      if (engine === "agent") throw new AgentFailure("session");
      const contextual = await resolveTermFromTranslation(
        term,
        translateEnglishToSpanish,
        createPostgresDictionaryStore(),
        AbortSignal.any([request.signal, AbortSignal.timeout(60_000)]),
      );
      if (!contextual)
        throw new Error("No se pudo determinar el sentido en esta oración.");
      const resolved = await finishReadingLookup(
        owner,
        term.id,
        token,
        contextual.resolution,
        contextual.ipa,
      );
      return resolved
        ? Response.json({
            ...resolved,
            lookupOutcome: "context_meaning",
            agentRequested,
          })
        : Response.json({ pending: true, agentRequested }, { status: 202 });
    } catch (error) {
      await finishReadingLookup(owner, term.id, token);
      return Response.json(
        {
          error:
            error instanceof AgentFailure
              ? error.message
              : "No se pudo resolver el sentido en esta oración. Puedes reintentar.",
          agentRequested,
        },
        { status: error instanceof AgentFailure ? 409 : 422 },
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
