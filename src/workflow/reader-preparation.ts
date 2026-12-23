import { AgentFailure } from "../domain/agent-runtime.ts";
import { occurrenceHint } from "../domain/study-evidence.ts";
import { pilotLanguageModel } from "../agents/pilot.ts";
import {
  lookupCmuVariants,
  resolveWordPhonetics,
} from "../domain/phonetics.ts";
import { renderSpeech, speechLocale } from "../providers/kokoro.ts";
import {
  claimReaderAudio,
  claimSavedTerms,
  finishReaderAudio,
  finishSavedTerms,
} from "../storage/reader-preparation.ts";
import {
  parseCombinedEntry,
  requestCombinedEntries,
} from "./generation/model-requests.ts";

export async function prepareSavedTerms(signal: AbortSignal) {
  const { token, terms } = await claimSavedTerms();
  if (!terms.length) return;
  const supported = terms.filter(
    (term) => lookupCmuVariants(term.form).length <= 1,
  );
  try {
    const [first] = supported;
    if (!first) {
      await finishSavedTerms(token, []);
      return;
    }
    const provider = await pilotLanguageModel(first.owner_id, {
      readingId: first.reading_id,
      operation: "reader_preparation",
    });
    const { entries } = await requestCombinedEntries(
      provider,
      supported.map((term, index) => ({
        candidate: index + 1,
        lemma: term.resolution.lemma,
        form: term.form,
        sentence: term.quote,
        ...occurrenceHint(term.quote, term.form, term.target_offset),
        resolvedMeaning: term.meaning,
        resolvedGloss: term.resolution.gloss,
        resolvedTranslation: term.resolution.translation,
      })),
      "B2",
      signal,
    );
    const prepared = new Map<string, Record<string, unknown>>();
    for (const entry of entries) {
      const parsed = parseCombinedEntry(entry);
      if (!parsed.success) continue;
      const term = supported[parsed.data.candidate - 1];
      if (!term) continue;
      const example = parsed.data.example.toLowerCase();
      if (
        example === term.quote.toLowerCase() ||
        (!example.includes(term.form.toLowerCase()) &&
          !example.includes(term.resolution.lemma.toLowerCase())) ||
        parsed.data.spanishExample.toLowerCase() === example
      )
        continue;
      prepared.set(term.lookup_id, parsed.data);
    }
    await finishSavedTerms(
      token,
      [...prepared].map(([id, entry]) => ({ id, entry })),
    );
  } catch (error) {
    const disabled =
      error instanceof AgentFailure &&
      (error.kind === "quota" || error.kind === "session");
    await finishSavedTerms(token, [], !disabled);
  }
}

export async function prepareReaderAudio(signal: AbortSignal) {
  const term = await claimReaderAudio();
  if (!term) return false;
  try {
    const phonetics = resolveWordPhonetics({
      word: term.form,
      lemma: term.resolution.lemma,
      partOfSpeech: term.resolution.partOfSpeech,
      gloss: term.resolution.gloss,
      evidenceText: term.quote,
      targetOffset: term.start_offset - term.quote_offset,
      accent: speechLocale(term.audio_voice),
    });
    let cacheHit: boolean | undefined;
    const key = await renderSpeech(
      term.form,
      {
        voice: term.audio_voice,
        speed: 1,
        interactive: term.audio_priority,
        onTiming(timing) {
          cacheHit = timing.cacheHit;
        },
      },
      signal,
      {
        targetWord: term.form,
        kokoroIpa: phonetics.kokoroIpa,
        partOfSpeech: term.resolution.partOfSpeech,
        gloss: term.resolution.gloss,
        sourceSentence: term.quote,
      },
    );
    await finishReaderAudio(term.token, key, false, cacheHit);
  } catch {
    await finishReaderAudio(term.token, undefined, signal.aborted);
  }
  return true;
}
