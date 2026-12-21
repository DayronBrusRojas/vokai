import { z } from "zod";
import { resolutionSchema, type ReadingTerm } from "../domain/reading.ts";
import { resolveWordPhonetics } from "../domain/phonetics.ts";
import { preliminaryGloss } from "../domain/reader-lexicon.ts";
import { findTargetOffsets } from "../domain/study-evidence.ts";
import type { LanguageModelProvider } from "../domain/providers.ts";
import { resolvePromptSpec } from "../../prompts/registry.mjs";
import {
  COMMON_SYSTEM_PROMPT,
  runStructured,
} from "./generation/model-requests.ts";

const lookupOutput = z.object({ lookup: resolutionSchema });

export async function resolveReadingTerm(
  provider: LanguageModelProvider,
  term: ReadingTerm,
  signal: AbortSignal,
) {
  const { lookup } = await runStructured(
    provider,
    lookupOutput,
    `${COMMON_SYSTEM_PROMPT} Explain only the selected English word or expression in Spanish and translate the exact sentence.`,
    {
      form: term.form,
      sentence: term.quote,
      targetOffset: term.start - term.offset,
      destinationLanguage: "es",
      ...(preliminaryGloss(term.form)
        ? { preliminaryGloss: preliminaryGloss(term.form) }
        : {}),
    },
    signal,
    undefined,
    resolvePromptSpec("readerLookup"),
  );
  if (lookup.translation.toLowerCase() === term.quote.toLowerCase())
    throw new Error("La traducción devuelta no está en español.");
  const expression = lookup.expression?.trim();
  const target = term.start - term.offset;
  if (
    !expression?.includes(" ") ||
    !findTargetOffsets(term.quote, expression, true).some(
      ({ start, end }) => start <= target && end >= term.end - term.offset,
    )
  )
    delete lookup.expression;
  const ipa = resolveWordPhonetics({
    word: term.form,
    lemma: lookup.lemma,
    partOfSpeech: lookup.partOfSpeech,
    gloss: lookup.gloss,
    evidenceText: term.quote,
    targetOffset: target,
    targetEnd: term.end - term.offset,
    accent: "en-US",
  }).ipa;
  return { lookup, ipa: ipa || undefined };
}
