import type { DeckInput } from "../../domain/decks.ts";
import { candidateKey, type DocumentCandidate } from "../../domain/document.ts";
import type { LanguageModelProvider } from "../../domain/providers.ts";
import type { normalizePassage } from "../../domain/stages.ts";
import { resolveCandidateOccurrence } from "../../domain/study-evidence.ts";
import { resolvePromptSpec } from "../../../prompts/registry.mjs";
import {
  COMMON_SYSTEM_PROMPT,
  loadPromptsV2,
  runStructured,
  wordsSchema,
} from "./model-requests.ts";

export async function mineVocabulary(
  provider: LanguageModelProvider,
  sentences: ReturnType<typeof normalizePassage>["sentences"],
  level: DeckInput["level"],
  limit: number,
  signal: AbortSignal,
  documentPreview = false,
  onWarning?: (message: string) => void,
) {
  const byId = new Map(sentences.map((sentence) => [sentence.id, sentence]));
  const [miningPrompt] = await loadPromptsV2(["vocabulary"]);
  const result = await runStructured(
    provider,
    wordsSchema,
    [
      COMMON_SYSTEM_PROMPT,
      miningPrompt,
      "Choose up to limit useful entries in pedagogical order. lemma MUST be the canonical lowercase base dictionary form (e.g. peer, whisper, draw, give up, hinge, NOT peered/whispered/drawn/gave up/hinges), while form is the exact substring in the sentence. Prefer a varied list. Do not repeat the same lemma and meaning across different sentences. Repeat a lemma only if its meaning is clearly different. Reject personal and translator names, navigation, ads, invented identifiers, and candidates absent from the selected citation. Prefer useful phrasal verbs, idioms and collocations; useful literary vocabulary is welcome. Return fewer than the limit if appropriate.",
      ...(documentPreview
        ? [
            "Supply senseHint as a brief English phrase for the exact contextual meaning. Use the same hint for equivalent meanings. Estimate cefr and identify the closest category. Omit a label when uncertain.",
          ]
        : []),
    ].join("\n"),
    {
      level: level,
      limit: limit,
      documentPreview,
      sentences: sentences.map(({ id, text }) => ({ id, text })),
    },
    signal,
    undefined,
    resolvePromptSpec("vocabulary"),
  );
  const unique = new Map<string, DocumentCandidate>();
  for (const candidate of result.candidates) {
    const lemma = candidate.lemma.toLowerCase().trim();
    const sentence = byId.get(candidate.sentenceId);
    if (!lemma || !sentence) continue;
    const resolved = resolveCandidateOccurrence(sentence, candidate);
    if (resolved.status === "ambiguous") {
      onWarning?.(
        `Se omitió «${lemma}» por aparición ambigua sin posición explícita en ${sentence.id}.`,
      );
      continue;
    }
    if (resolved.status === "invalid_offset") {
      onWarning?.(
        `Se omitió «${lemma}» por coordenadas inválidas (${resolved.reason}) en ${sentence.id}.`,
      );
      continue;
    }
    if (resolved.status !== "resolved") continue;
    const item: DocumentCandidate = {
      ...candidate,
      lemma,
      form: resolved.form,
      startOffset: resolved.startOffset,
      endOffset: resolved.endOffset,
      documentStart: resolved.documentStart,
      documentEnd: resolved.documentEnd,
    };
    unique.set(candidateKey(item), item);
  }
  return [...unique.values()].slice(0, limit);
}

export async function minePassage(
  provider: LanguageModelProvider,
  sentences: ReturnType<typeof normalizePassage>["sentences"],
  level: DeckInput["level"],
  limit: number,
  signal: AbortSignal,
  documentPreview = false,
  onBatch?: (candidates: DocumentCandidate[]) => void,
  onWarning?: (message: string) => void,
) {
  if (
    limit <= 12 &&
    sentences.reduce((size, sentence) => size + sentence.text.length, 0) <= 6800
  ) {
    return mineVocabulary(
      provider,
      sentences,
      level,
      limit,
      signal,
      documentPreview,
      onWarning,
    );
  }
  const selected: DocumentCandidate[] = [];
  const hintedSenses = new Map<string, Set<string>>();
  let offset = 0;
  const groups: (typeof sentences)[] = [];
  while (offset < sentences.length) {
    const group: typeof sentences = [];
    let size = 0;
    while (
      offset < sentences.length &&
      group.length < (documentPreview ? 28 : 12) &&
      size + sentences[offset].text.length <= (documentPreview ? 5200 : 3800)
    ) {
      const sentence = sentences[offset++];
      group.push(sentence);
      size += sentence.text.length;
    }
    groups.push(group);
  }
  const prioritized: DocumentCandidate[][] = [];
  const ordered = () => {
    const balanced: DocumentCandidate[] = [];
    for (let rank = 0; rank < 12; rank++) {
      for (const group of prioritized)
        if (group[rank]) balanced.push(group[rank]);
    }
    return balanced.slice(0, limit);
  };
  for (const group of groups) {
    if (!documentPreview && selected.length >= limit) break;
    const candidates = await mineVocabulary(
      provider,
      group,
      level,
      documentPreview ? 12 : Math.min(12, limit - selected.length),
      signal,
      documentPreview,
      onWarning,
    );
    const batch: DocumentCandidate[] = [];
    for (const candidate of candidates) {
      if (documentPreview) {
        const hint =
          candidate.senseHint
            ?.toLowerCase()
            .replace(/[^\p{L}\p{N}]+/gu, " ")
            .trim() ?? "";
        const seen = hintedSenses.get(candidate.lemma) ?? new Set<string>();
        // Collapse only when both occurrences explicitly declare the same senseHint;
        // un-hinted occurrences stay separate until enrichment resolves their senses.
        if (hint && seen.has(hint)) continue;
        if (hint) seen.add(hint);
        hintedSenses.set(candidate.lemma, seen);
      }
      selected.push(candidate);
      batch.push(candidate);
    }
    prioritized.push(batch);
    if (onBatch) onBatch(documentPreview ? ordered() : [...selected]);
  }
  return documentPreview ? ordered() : selected;
}
