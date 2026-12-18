import { z } from "zod";
import { normalizePassage } from "./stages.ts";

export const accessStates = {
  SUCCESS: "Se encontró texto utilizable.",
  PARTIAL_CONTENT:
    "Puedes estudiar la parte disponible. La cobertura del capítulo es parcial.",
  ACCESS_RESTRICTED:
    "El sitio restringe el acceso automático a este contenido.",
  HTTP_FORBIDDEN:
    "La página denegó el acceso (HTTP 403). Puedes pegar el texto.",
  HTTP_RATE_LIMITED:
    "La página recibió demasiadas solicitudes (HTTP 429). Espera o pega el texto.",
  LOGIN_REQUIRED:
    "La página solicita iniciar sesión para consultar el contenido.",
  JAVASCRIPT_REQUIRED: "La página necesita JavaScript para mostrar el texto.",
  INSUFFICIENT_CONTENT:
    "No encontramos suficiente texto para preparar tarjetas.",
  UNSUPPORTED_CONTENT: "La dirección o el tipo de contenido no es compatible.",
  LANGUAGE_MISMATCH: "El contenido detectado no está principalmente en inglés.",
  NETWORK_ERROR: "No pudimos conectar con la página.",
  TIMEOUT: "El análisis superó el tiempo de espera.",
  EXTRACTION_ERROR:
    "Se descargó la página, pero no pudimos extraer su lectura.",
  UNCERTAIN_EXTRACTION:
    "No pudimos confirmar qué parte de la página sirve para estudiar.",
} as const;

export type AccessState = keyof typeof accessStates;
export const isUsable = (state: AccessState) =>
  state === "SUCCESS" || state === "PARTIAL_CONTENT";
export const analysisStages = {
  queued: "Análisis en espera",
  connecting: "Conectando con la página",
  downloading: "Descargando el contenido",
  extracting: "Identificando el texto principal",
  language: "Analizando el idioma",
  classifying: "Confirmando la narración y excluyendo otros bloques",
  mining: "Identificando vocabulario y estimando su dificultad",
  preview: "Preparando la vista previa",
  done: "Análisis terminado",
} as const;
export type AnalysisStage = keyof typeof analysisStages;

export const blockKinds = [
  "narration",
  "dialogue",
  "chapter_heading",
  "translator_note",
  "attribution",
  "advertisement",
  "navigation",
  "reader_comment",
  "recommendation",
  "duplicated_content",
  "unrelated_content",
  "uncertain",
] as const;
export type BlockKind = (typeof blockKinds)[number];
export interface DocumentBlock {
  id: string;
  text: string;
  kind?: BlockKind;
}

export const candidateSchema = z.object({
  lemma: z.string().min(1).max(70),
  form: z.string().min(1).max(70),
  sentenceId: z.string().min(1).max(15),
  /** Sentence-local UTF-16 start offset (inclusive). */
  startOffset: z.number().int().nonnegative().optional(),
  /** Sentence-local UTF-16 end offset (exclusive). */
  endOffset: z.number().int().nonnegative().optional(),
  /** Optional 0-based occurrence index inside the sentence. */
  occurrenceIndex: z.number().int().nonnegative().optional(),
  senseHint: z.string().trim().min(1).max(100).optional(),
  cefr: z.enum(["A1", "A2", "B1", "B2", "C1", "C2"]).optional(),
  category: z
    .enum([
      "noun",
      "verb",
      "adjective",
      "adverb",
      "phrasal",
      "idiom",
      "abstract",
      "other",
    ])
    .optional(),
});
export type DocumentCandidate = z.infer<typeof candidateSchema> & {
  selectionId?: string;
  /** Absolute UTF-16 start offset (inclusive) in the normalized passage text. */
  documentStart?: number;
  /** Absolute UTF-16 end offset (exclusive) in the normalized passage text. */
  documentEnd?: number;
};

export const sourceCharacterLimit = 60_000;
const words = (text: string) => text.match(/\p{L}+(?:[’'-]\p{L}+)*/gu) ?? [];
export const wordCount = (text: string) => words(text).length;
export function passageStats(text: string) {
  const tokens = words(text);
  return {
    words: tokens.length,
    uniqueWords: new Set(
      tokens.map((token) => token.toLowerCase().replaceAll("’", "'")),
    ).size,
    characters: text.length,
    sentences: text ? normalizePassage(text).sentences.length : 0,
  };
}

export interface AnalyzedDocument {
  state: AccessState;
  title?: string;
  sourceUrl?: string;
  author?: string;
  translator?: string;
  attributions?: string[];
  notes?: string[];
  language?: string;
  recoveredWords?: number;
  reviewedParagraphs?: number;
  recoverableParagraphs?: number;
  paragraphs?: number;
  excludedBlocks?: number;
  paragraphEvidence?: { blockId: string; start: number; end: number }[];
  warnings: string[];
  errorKind?: import("./agent-runtime.ts").AgentFailureKind;
  text: string;
  stats: ReturnType<typeof passageStats>;
  blocks: { id: string; kind: BlockKind }[];
  candidates: DocumentCandidate[];
  timings: {
    accessMs?: number;
    extractionMs?: number;
    cleaningMs?: number;
    classificationMs?: number;
    vocabularyMs?: number;
  };
}

export type AnalysisView = {
  id: string;
  stage: AnalysisStage;
  startedAt?: string;
  knownLemmas?: string[];
  result?: AnalyzedDocument;
};

export function candidateKey(item: DocumentCandidate) {
  if (item.selectionId) return item.selectionId;
  if (
    typeof item.startOffset === "number" &&
    typeof item.endOffset === "number"
  ) {
    return `${item.sentenceId}:${item.lemma}@${item.startOffset}-${item.endOffset}`;
  }
  return `${item.sentenceId}:${item.lemma}`;
}

export function isLegacyCandidateKey(key: string) {
  return !/@\d+-\d+$/.test(key);
}
