import { pilotEnabled, pilotLanguageModel } from "../agents/pilot.ts";
import { AgentFailure } from "../domain/agent-runtime.ts";
import { resolveWordInContext } from "../domain/english-dictionary.ts";
import { resolveWordPhonetics } from "../domain/phonetics.ts";
import { alignedResolution } from "../domain/reader-translation.ts";
import { preferencesFor } from "../modules/preferences/server.ts";
import { translateEnglishToSpanish } from "../providers/local-translator.ts";
import { database } from "../storage/database.ts";
import { createPostgresDictionaryStore } from "../storage/dictionary.ts";
import { enqueueReaderAudio } from "../storage/reader-preparation.ts";
import {
  readPreparedSentence,
  recordReaderCacheEvent,
} from "../storage/reader-translation.ts";
import {
  audioForVoice,
  claimReadingLookup,
  finishReadingLookup,
  lookupForAudio,
  setLookupSentenceTranslation,
  updateReadingTerm,
} from "../storage/readings.ts";
import {
  cachedTranslation,
  resolveTermFromTranslation,
} from "./contextual-lookup.ts";
import { prepareReaderWindow } from "./reader-prefetch.ts";
import { resolveReadingTerm } from "./reading-lookup.ts";

export interface VocabularyResult {
  status: number;
  body?: unknown;
  error?: string;
}

export async function recordLookupMeasurement(params: {
  owner: string;
  readingId: string;
  eventId: string;
  outcome: string;
  agentRequested: boolean;
  durationMs: number;
}) {
  await database().query(
    `INSERT INTO vokai_reader_lookup_measurement(owner_id,reading_id,id,outcome,agent_requested,duration_ms)
     SELECT owner_id,id,$3,$4,$5,$6 FROM vokai_reading WHERE owner_id=$1 AND id=$2
     ON CONFLICT DO NOTHING`,
    [
      params.owner,
      params.readingId,
      params.eventId,
      params.outcome,
      params.agentRequested,
      params.durationMs,
    ],
  );
}

export async function resolveVocabularyAudio(
  owner: string,
  readingId: string,
  termId: string,
): Promise<VocabularyResult> {
  const term = await lookupForAudio(owner, readingId, termId);
  if (!term?.resolution)
    return { status: 404, error: "Consulta no encontrada." };
  const { voice } = await preferencesFor(owner, `reading:${readingId}`);
  if (!audioForVoice(term, voice)) {
    if (term.audio_voice === voice && term.audio_failed) {
      return {
        status: 422,
        error: "Kokoro no pudo preparar esta pronunciación.",
      };
    }
    if (!term.audio_priority || term.audio_voice !== voice) {
      await enqueueReaderAudio(owner, readingId, term.id, voice);
    }
    return { status: 202, body: { pending: true } };
  }
  return {
    status: 200,
    body: {
      url: `/api/readings/${readingId}/vocabulary?audio=${term.id}&voice=${voice}`,
    },
  };
}

export async function mutateVocabularyTerm(params: {
  owner: string;
  readingId: string;
  termId: string;
  action: "save" | "known" | "remove";
  meaning?: string;
}): Promise<VocabularyResult> {
  const { owner, readingId, termId, action, meaning } = params;
  const term = await updateReadingTerm(
    owner,
    readingId,
    termId,
    action,
    meaning,
    action === "save"
      ? (await preferencesFor(owner, `reading:${readingId}`)).voice
      : undefined,
  );
  if (!term) return { status: 404, error: "Consulta no encontrada." };
  // A saved word becomes a card: keep the real translation of its sentence
  // instead of the dictionary placeholder, so the card preserves its context.
  if (
    action === "save" &&
    term.resolution?.translation.startsWith("Sentido en contexto:")
  ) {
    const translation = await cachedTranslation(
      translateEnglishToSpanish,
      term.quote,
      AbortSignal.timeout(15_000),
    ).catch(() => "");
    if (translation) {
      await setLookupSentenceTranslation(
        owner,
        readingId,
        term.id,
        translation,
      );
      term.resolution = { ...term.resolution, translation };
    }
  }
  return { status: 200, body: term };
}

export async function executeVocabularyLookup(params: {
  owner: string;
  readingId: string;
  body: {
    chapter: number;
    paragraph: number;
    start: number;
    end: number;
    specific?: boolean;
    engine?: "auto" | "agent" | "local";
  };
  signal: AbortSignal;
}): Promise<VocabularyResult> {
  const { owner, readingId, body, signal } = params;
  const claimed = await claimReadingLookup(
    owner,
    readingId,
    body,
    Boolean(body.specific),
  );
  if (!claimed) {
    return {
      status: 400,
      error: "Selecciona una palabra o una expresión de la lectura.",
    };
  }
  if (claimed.term.resolution && !body.specific) {
    await recordReaderCacheEvent(owner, readingId).catch(() => {});
    return {
      status: 200,
      body: { ...claimed.term, lookupOutcome: "cached_meaning" },
    };
  }
  if (!claimed.token) {
    await recordReaderCacheEvent(owner, readingId, true).catch(() => {});
    return { status: 202, body: { pending: true } };
  }

  const { term, token } = claimed;
  const scope = { owner, reading: readingId, chapter: body.chapter };
  let agentRequested = false;

  try {
    if (!body.specific) {
      let sentence = await readPreparedSentence(scope, body);
      if (sentence)
        await recordReaderCacheEvent(owner, readingId).catch(() => {});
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
          pronunciation.ipa !== "No disponible" ? pronunciation.ipa : undefined,
        );
        if (ready?.resolution) {
          return {
            status: 200,
            body: {
              ...ready,
              lookupOutcome: "prepared_meaning",
              agentRequested,
            },
          };
        }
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
        if (ready?.resolution) {
          return {
            status: 200,
            body: {
              ...ready,
              lookupOutcome: "dictionary_meaning",
              agentRequested: false,
            },
          };
        }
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
          AbortSignal.any([signal, AbortSignal.timeout(16_000)]),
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
      if (ready?.resolution) {
        return {
          status: 200,
          body: {
            ...ready,
            lookupOutcome: agentRequested
              ? "agent_meaning"
              : "prepared_meaning",
            agentRequested,
          },
        };
      }
      if (sentence) {
        return {
          status: 200,
          body: {
            sentenceTranslation: sentence.result.translation,
            agentRequested,
          },
        };
      }
      return pending
        ? { status: 202, body: { pending: true, agentRequested } }
        : { status: 200, body: { sentenceTranslation: null, agentRequested } };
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
          ? {
              status: 200,
              body: {
                ...resolved,
                lookupOutcome: "agent_meaning",
                agentRequested,
              },
            }
          : { status: 202, body: { pending: true, agentRequested } };
      } catch (error) {
        if (engine === "agent") throw error;
      }
    }
    if (engine === "agent") throw new AgentFailure("session");
    const contextual = await resolveTermFromTranslation(
      term,
      translateEnglishToSpanish,
      createPostgresDictionaryStore(),
      AbortSignal.any([signal, AbortSignal.timeout(60_000)]),
    );
    if (!contextual) {
      throw new Error("No se pudo determinar el sentido en esta oración.");
    }
    const resolved = await finishReadingLookup(
      owner,
      term.id,
      token,
      contextual.resolution,
      contextual.ipa,
    );
    return resolved
      ? {
          status: 200,
          body: {
            ...resolved,
            lookupOutcome: "context_meaning",
            agentRequested,
          },
        }
      : { status: 202, body: { pending: true, agentRequested } };
  } catch (error) {
    await finishReadingLookup(owner, term.id, token);
    return {
      status: error instanceof AgentFailure ? 409 : 422,
      body: {
        error:
          error instanceof AgentFailure
            ? error.message
            : "No se pudo resolver el sentido en esta oración. Puedes reintentar.",
        agentRequested,
      },
    };
  }
}
