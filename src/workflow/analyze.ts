import { z } from "zod";
import { AgentFailure, agentFailureKind } from "../domain/agent-runtime.ts";
import type { DeckInput } from "../domain/decks.ts";
import { maxGeneratedCards } from "../domain/decks.ts";
import {
  blockKinds,
  isUsable,
  passageStats,
  sourceCharacterLimit,
  wordCount,
  type AccessState,
  type AnalysisStage,
  type AnalyzedDocument,
  type BlockKind,
  type DocumentBlock,
} from "../domain/document.ts";
import type { LanguageModelProvider } from "../domain/providers.ts";
import { normalizePassage, vocabularySentences } from "../domain/stages.ts";
import { resolvePromptSpec } from "../../prompts/registry.mjs";
import { loadPromptsV2, runStructured } from "./generation/model-requests.ts";
import { minePassage } from "./generation/vocabulary-mining.ts";
import {
  detectLanguage,
  recoverWebDocument,
  type RecoveredDocument,
} from "./web-document.ts";

const decisions = z.object({
  blocks: z
    .array(
      z.object({ id: z.string().regex(/^b\d+$/), kind: z.enum(blockKinds) }),
    )
    .max(32),
});
const isMain = (kind?: BlockKind) =>
  kind === "narration" || kind === "dialogue";

export function emptyAnalysis(
  state: AccessState,
  warnings: string[] = [],
): AnalyzedDocument {
  return {
    state,
    warnings,
    text: "",
    stats: passageStats(""),
    blocks: [],
    candidates: [],
    timings: {},
  };
}

function boundedBlocks(blocks: DocumentBlock[]) {
  const requested =
    Number(process.env.VOKAI_WEB_ANALYSIS_CHARS) || sourceCharacterLimit;
  const limit = Math.min(sourceCharacterLimit, Math.max(600, requested));
  const batches: DocumentBlock[][] = [];
  let batch: DocumentBlock[] = [];
  let size = 0;
  let total = 0;
  let skipped = false;
  for (const block of blocks) {
    if (total >= limit) {
      skipped = true;
      break;
    }
    const remaining = limit - total;
    // Split oversized prose only at exact sentence boundaries. The source IDs remain stable.
    let next = block;
    if (block.text.length > remaining) {
      skipped = true;
      const prefix = normalizePassage(block.text.slice(0, sourceCharacterLimit))
        .sentences.filter(
          (sentence) =>
            sentence.start + sentence.text.length <= remaining &&
            /[.!?…]['’”")\]]?$/u.test(sentence.text),
        )
        .at(-1);
      if (!prefix) break;
      next = {
        ...block,
        text: block.text.slice(0, prefix.start + prefix.text.length),
      };
    }
    if (
      batch.length &&
      (size + next.text.length > 3500 || batch.length >= 32)
    ) {
      batches.push(batch);
      batch = [];
      size = 0;
    }
    batch.push(next);
    size += next.text.length;
    total += next.text.length + 2;
  }
  if (batch.length) batches.push(batch);
  return { batches, skipped, limit };
}

export async function analyzeRecovered(
  recovered: RecoveredDocument,
  level: DeckInput["level"],
  report: (stage: AnalysisStage) => Promise<void>,
  signal: AbortSignal,
  providedModel?: LanguageModelProvider,
  purpose: "deck" | "reader" = "deck",
  candidateLimit = maxGeneratedCards,
): Promise<AnalyzedDocument> {
  const {
    state,
    title,
    sourceUrl,
    author,
    translator,
    attributions,
    warnings,
    timing,
  } = recovered;
  const result: AnalyzedDocument = {
    ...emptyAnalysis(state, [...warnings]),
    title,
    sourceUrl,
    author,
    translator,
    attributions,
    timings: { ...timing },
  };
  if (!isUsable(state)) return result;
  const prose = recovered.blocks.filter((block) => !block.kind);
  result.recoveredWords =
    recovered.recoveredWords ??
    recovered.blocks.reduce((sum, block) => sum + wordCount(block.text), 0);
  await report("language");
  result.language = detectLanguage(
    prose
      .slice(0, 60)
      .map((block) => block.text)
      .join(" "),
    recovered.languageHint,
  );
  if (result.language !== "en") {
    result.state =
      result.language === "unknown"
        ? "UNCERTAIN_EXTRACTION"
        : "LANGUAGE_MISMATCH";
    return result;
  }
  const provider = providedModel;
  if (!provider && (!recovered.markupNarration || purpose === "deck")) {
    result.state = "UNCERTAIN_EXTRACTION";
    result.warnings.push(
      "Conecta un agente en Ajustes y vuelve a intentar el análisis.",
    );
    return result;
  }
  const { batches, skipped, limit } = boundedBlocks(prose);
  const kinds = new Map(
    recovered.blocks.flatMap((block) =>
      block.kind ? [[block.id, block.kind] as const] : [],
    ),
  );
  const included: DocumentBlock[] = [];
  result.recoverableParagraphs = prose.length;
  await report("classifying");
  const classification = performance.now();
  const [prompt] = recovered.markupNarration
    ? []
    : await loadPromptsV2(["document"]);
  try {
    for (const batch of batches) {
      signal.throwIfAborted();
      if (recovered.markupNarration) {
        for (const block of batch) kinds.set(block.id, "narration");
        included.push(...batch);
        continue;
      }
      const classified = await runStructured(
        provider!,
        decisions,
        prompt!,
        { blocks: batch },
        signal,
        undefined,
        resolvePromptSpec("document"),
      );
      for (const block of batch) {
        const matches = classified.blocks.filter(
          (decision) => decision.id === block.id,
        );
        const kind = matches.length === 1 ? matches[0].kind : "uncertain";
        kinds.set(block.id, kind);
        if (isMain(kind)) included.push(block);
      }
    }
  } catch (error) {
    if (signal.aborted) throw error;
    const kind = agentFailureKind(error);
    if (
      kind === "quota" ||
      kind === "session" ||
      kind === "busy" ||
      kind === "cancelled"
    ) {
      throw error instanceof AgentFailure
        ? error
        : new AgentFailure(kind, error);
    }
    result.warnings.push(
      "El proveedor de texto no pudo completar la clasificación. Revisa Ajustes e inténtalo de nuevo.",
    );
    result.errorKind = kind;
    result.state = "UNCERTAIN_EXTRACTION";
    return result;
  } finally {
    result.timings.classificationMs = Math.round(
      performance.now() - classification,
    );
  }
  result.blocks = recovered.blocks.flatMap(({ id }) => {
    const kind = kinds.get(id);
    return kind ? [{ id, kind }] : [];
  });
  let offset = 0;
  result.paragraphEvidence = included.map((block) => {
    const start = offset;
    const end = start + block.text.length;
    offset = end + 2;
    return { blockId: block.id, start, end };
  });
  result.text = included.map((block) => block.text).join("\n\n");
  result.paragraphs = included.length;
  result.reviewedParagraphs = batches.reduce(
    (sum, batch) => sum + batch.length,
    0,
  );
  result.excludedBlocks = recovered.blocks.length - included.length;
  if (purpose === "reader")
    result.notes = recovered.blocks
      .filter((block) => block.kind === "translator_note")
      .slice(0, 20)
      .map((block) => block.text.slice(0, 1000));
  result.stats = passageStats(result.text);
  if (skipped || result.blocks.some((block) => block.kind === "uncertain")) {
    result.state = "PARTIAL_CONTENT";
  }
  if (skipped)
    result.warnings.push(
      `El análisis empieza al inicio del texto recuperado y admite hasta ${limit.toLocaleString("es")} caracteres. La vista previa muestra el fragmento utilizado.`,
    );
  if (result.blocks.some((block) => block.kind === "uncertain"))
    result.warnings.push(
      "Los bloques dudosos quedaron fuera del texto de estudio.",
    );
  if (result.state === "PARTIAL_CONTENT")
    result.warnings.push(
      "Se conserva el orden del HTML recuperado. El orden y la integridad de la publicación original no se pudieron confirmar.",
    );
  if (result.text.trim().length < 20) {
    result.state = "INSUFFICIENT_CONTENT";
    result.errorKind = "insufficient_content";
    result.warnings.push("El fragmento tiene menos de 20 caracteres útiles.");
    return result;
  }
  if (result.stats.sentences <= 1 && !/[.!?…]['’”")\]]?$/u.test(result.text)) {
    result.state = "UNCERTAIN_EXTRACTION";
    result.warnings.push(
      "El fragmento termina sin un límite de oración reconocible.",
    );
    return result;
  }
  if (purpose === "reader") return result;
  await report("mining");
  const mining = performance.now();
  try {
    const sentences = vocabularySentences(normalizePassage(result.text));
    if (sentences.length)
      result.candidates = await minePassage(
        provider!,
        sentences,
        level,
        candidateLimit,
        signal,
        true,
        (candidates) => {
          result.candidates = candidates;
        },
      );
    if (!result.candidates.length) {
      result.state = "INSUFFICIENT_CONTENT";
      result.errorKind = "insufficient_content";
      result.warnings.push(
        "No encontramos vocabulario con una cita apta para tu nivel.",
      );
    }
  } catch (error) {
    if (signal.aborted) throw error;
    const kind = agentFailureKind(error);
    if (
      kind === "quota" ||
      kind === "session" ||
      kind === "busy" ||
      kind === "cancelled"
    ) {
      throw error instanceof AgentFailure
        ? error
        : new AgentFailure(kind, error);
    }
    result.errorKind = kind;
    result.state = result.candidates.length
      ? "PARTIAL_CONTENT"
      : "UNCERTAIN_EXTRACTION";
    result.warnings.push(
      result.candidates.length
        ? "Se conservaron los candidatos validados antes de que se interrumpiera el análisis."
        : "El proveedor no pudo identificar candidatos. Revisa Ajustes o inténtalo otra vez.",
    );
  } finally {
    result.timings.vocabularyMs = Math.round(performance.now() - mining);
  }
  return result;
}

export async function analyzeUrl(
  url: string,
  level: DeckInput["level"],
  report: (stage: AnalysisStage) => Promise<void>,
  signal: AbortSignal,
  provider?: LanguageModelProvider,
  purpose: "deck" | "reader" = "deck",
  candidateLimit = maxGeneratedCards,
) {
  const result = await analyzeRecovered(
    await recoverWebDocument(url, signal, undefined, report),
    level,
    report,
    signal,
    provider,
    purpose,
    candidateLimit,
  );
  if (isUsable(result.state)) await report("preview");
  return result;
}
