import { z } from "zod";
import { cardSchema, requestSchema } from "./contracts.ts";
import { candidateKey, type DocumentCandidate } from "./document.ts";
import type { ReaderResolution } from "./reading.ts";

export const maxGeneratedCards = 100;
export interface GenerationPlan {
  providerId?: string;
  text: string;
  sourceUrl: string | null;
  sourceCredits?: {
    author?: string;
    translator?: string;
    attributions: string[];
  };
  candidates: DocumentCandidate[];
  reading?: {
    id: string;
    author?: string;
    credits: string[];
    entries: Record<
      string,
      {
        resolution: ReaderResolution;
        senseKey?: string;
        chapter: number;
        paragraph: number;
        offset: number;
        sentenceOffset?: number;
        preparedEntry?: Record<string, unknown>;
        preparedWordAudio?: string;
        preparedWordVoice?: VoiceId;
      }
    >;
  };
}

export function hasPreparedReadingPlan(plan?: GenerationPlan) {
  return Boolean(
    plan?.reading &&
    plan.candidates.length &&
    plan.candidates.every(
      (candidate) =>
        plan.reading?.entries[candidateKey(candidate)]?.preparedEntry,
    ),
  );
}

export const voiceIdSchema = z.enum([
  "af_heart",
  "am_michael",
  "bf_emma",
  "bm_george",
]);

export const createDeckSchema = requestSchema
  .pick({ source: true, level: true, maxCards: true })
  .extend({
    maxCards: z.number().int().min(1).max(maxGeneratedCards),
    title: z.string().trim().min(1).max(100),
    requestId: z.uuid(),
    voice: voiceIdSchema.default("af_heart"),
    speed: z.number().min(0.75).max(1.25).default(1),
    analysisId: z.uuid().optional(),
    automaticSource: z.boolean().optional(),
    selectedCandidates: z
      .array(z.string().max(100))
      .min(1)
      .max(maxGeneratedCards)
      .optional(),
  });

export const ratingSchema = z.enum(["again", "hard", "good", "easy"]);

const manualSentence = z.object({
  text: z.string().trim().min(1).max(600),
  translation: z.string().trim().min(1).max(600),
});
export const manualCardSchema = z
  .object({
    id: z.uuid(),
    lemma: z.string().trim().min(1).max(120),
    originalForm: z.string().trim().min(1).max(120),
    partOfSpeech: z.string().trim().min(1).max(60),
    gloss: z.string().trim().min(1).max(500),
    translation: z.string().trim().min(1).max(500),
    evidence: manualSentence,
    example: manualSentence,
  })
  .refine((card) => card.evidence.text.includes(card.originalForm));
export type ManualCard = z.infer<typeof manualCardSchema>;

export const editCardSchema = z.object({
  revision: z.number().int().positive(),
  lemma: z.string().trim().min(1).max(120).optional(),
  originalForm: z.string().trim().min(1).max(120).optional(),
  partOfSpeech: z.string().trim().min(1).max(60).optional(),
  gloss: z.string().trim().min(1).max(500).optional(),
  translation: z.string().trim().min(1).max(500),
  sourceText: z.string().trim().min(1).max(600).optional(),
  sourceTranslation: z.string().trim().min(1).max(600),
  example: z.string().trim().min(1).max(600).optional(),
  exampleTranslation: z.string().trim().min(1).max(600).optional(),
  examples: z
    .array(
      z.object({
        text: z.string().trim().min(1).max(600),
        translation: z.string().trim().min(1).max(600),
      }),
    )
    .min(1)
    .max(4)
    .optional(),
  difficulty: z.enum(["low", "medium", "high"]).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(8).optional(),
  phonetics: z
    .object({
      ipa: z.string().trim().min(1).max(160),
      spanishApprox: z.string().trim().max(160).optional(),
      syllables: z.array(z.string().trim().min(1).max(40)).max(16).optional(),
      accent: z.enum(["en-US", "en-GB"]).optional(),
      selectedVariantIndex: z.number().int().nonnegative().optional(),
      verification: z.enum(["verified", "estimated", "unavailable"]).optional(),
    })
    .optional(),
});

export const stages = {
  queued: "En cola",
  extracting: "Leyendo tu contenido",
  mining: "Seleccionando vocabulario",
  enriching: "Preparando significados y ejemplos",
  phonetics: "Preparando la pronunciación",
  images: "Buscando imágenes",
  audio: "Creando pronunciaciones",
  saving: "Preparando tu mazo",
  completed: "Completado",
  paused: "En pausa",
  cancelled: "Cancelado",
  error: "Error recuperable",
} as const;

export type DeckInput = z.infer<typeof createDeckSchema>;
export type Rating = z.infer<typeof ratingSchema>;
export type EditCard = z.infer<typeof editCardSchema>;
export type Stage = keyof typeof stages;
export type VoiceId = z.infer<typeof voiceIdSchema>;

export const visualResolutionSchema = z.object({
  strategy: z.enum(["search", "generate", "none"]),
  outcome: z.enum([
    "retrieved",
    "generated",
    "reused",
    "pending",
    "rejected",
    "omitted",
    "fallback_retrieved",
  ]),
  cacheHit: z.boolean().optional(),
  avoidedGeneration: z.boolean().optional(),
  reason: z.string().max(320).optional(),
  durationMs: z.number().nonnegative().optional(),
});

export const DEFAULT_MEDIA_MAX_ATTEMPTS = 3;

export const mediaResourceStateSchema = z.enum([
  "pending",
  "available",
  "partial",
  "retryable_failure",
  "permanent_failure",
  "omitted",
  "exhausted",
]);
export type MediaResourceState = z.infer<typeof mediaResourceStateSchema>;

export const mediaRecoveryEntrySchema = z.object({
  state: mediaResourceStateSchema,
  attempts: z.number().int().nonnegative(),
  maxAttempts: z.number().int().positive().optional(),
  nextRetryAt: z.string().optional(),
  lastError: z.string().max(240).optional(),
  lastErrorKind: z.enum(["temporary", "permanent"]).optional(),
});
export type MediaRecoveryEntry = z.infer<typeof mediaRecoveryEntrySchema>;

export const studyCardSchema = cardSchema.and(
  z.object({
    verbForms: z
      .object({
        past: z.string().trim().min(1).max(100),
        participle: z.string().trim().min(1).max(100),
      })
      .optional(),
    difficulty: z.enum(["low", "medium", "high"]),
    tags: z.array(z.string()).max(8),
    imageStatus: z.enum(["attached", "pending", "unavailable", "omitted"]),
    imageResolution: visualResolutionSchema.optional(),
    audioStatus: z.enum(["ready", "partial", "unavailable"]),
    mediaCheckpoint: z
      .object({
        image: z.boolean(),
        audio: z.boolean(),
        imageRecovery: mediaRecoveryEntrySchema.optional(),
        audioRecovery: mediaRecoveryEntrySchema.optional(),
      })
      .optional(),
    generationCandidateKey: z.string().max(100).optional(),
    readingReference: z
      .object({
        id: z.uuid(),
        chapter: z.number().int().nonnegative(),
        paragraph: z.number().int().nonnegative(),
        offset: z.number().int().nonnegative(),
        senseKey: z.string().max(360).optional(),
      })
      .optional(),
    sourceUrl: z.url().nullable().optional(),
    sourceCredits: z
      .object({
        author: z.string().max(200).optional(),
        translator: z.string().max(200).optional(),
        attributions: z.array(z.string().max(300)).max(8).optional(),
      })
      .optional(),
  }),
);
export type StudyCard = z.infer<typeof studyCardSchema>;
export type VisualResolution = z.infer<typeof visualResolutionSchema>;

export interface VisualMetrics {
  imagesRetrieved: number;
  imagesGenerated: number;
  imagesReused: number;
  imagesPending: number;
  imagesRejected: number;
  visualCoverage: number;
  searchMs: number;
  generateMs: number;
  cacheMs: number;
  cacheAvoidedGenerations: number;
  additionalCostUsd: number;
  queries?: {
    requests: number;
    candidates: number;
    rejected: number;
    providerErrors: number;
    timeouts: number;
    downloadErrors: number;
  };
}

export interface DeckMetrics {
  extractMs?: number;
  sourceAnalysisMs?: number;
  miningMs?: number;
  llmEnrichMs?: number;
  segmentationMs?: number;
  validationMs?: number;
  repairMs?: number;
  repairCalls?: number;
  translationMs?: number;
  cardPreparationMs?: number;
  publicationMs?: number;
  phoneticsMs?: number;
  imageMs?: number;
  audioMs?: number;
  audioCached?: number;
  audioStages?: {
    queueMs: number;
    planMs: number;
    cacheMs: number;
    loadMs: number;
    synthesisMs: number;
    writeMs: number;
  };
  preparedEntriesReused?: number;
  timeToFirstCardMs?: number;
  linguisticCompletedMs?: number;
  milestonesMs?: Record<string, number>;
  timeToFirstAudioMs?: number;
  timeToFirstImageMs?: number;
  totalMs?: number;
  cardsCompleted: number;
  candidatesSelected?: number;
  meaningsValidated?: number;
  translationsValidated?: number;
  phoneticsResolved?: number;
  recoverableCards?: number;
  failedCandidateKeys?: string[];
  audiosGenerated: number;
  imagesFound: number;
  visualMetrics?: VisualMetrics;
  providerId?: string;
  model?: string;
  warnings: string[];
}

export interface DeckProgress {
  done: number;
  total: number;
  cardsCompleted?: number;
  audiosGenerated?: number;
  imagesFound?: number;
  warnings?: string[];
  metrics?: DeckMetrics;
  retryCandidates?: string[];
  mediaWork?: {
    audio?: string;
    image?: { cardId: string; action: "searching" | "generating" };
  };
}

export interface DeckSummary {
  id: string;
  title: string;
  level: DeckInput["level"];
  stage: Stage;
  progress: DeckProgress;
  total: number;
  newCount: number;
  learningCount: number;
  reviewCount: number;
  description: string;
  targetDeckId: string | null;
  due: number;
  createdAt?: string;
  cardsRequested?: number;
  sourceUrl?: string | null;
  readingTitle?: string;
  readingId?: string;
  lastReviewedAt?: string;
  error: string | null;
  errorKind?: string | null;
}

const TERMINAL_MEDIA_STATES = new Set<MediaResourceState>([
  "available",
  "omitted",
  "permanent_failure",
  "exhausted",
]);

export function mediaBackoffMs(attempt: number) {
  return Math.min(60_000, 1_000 * 2 ** Math.max(0, attempt - 1));
}

export function classifyMediaError(error: unknown): "temporary" | "permanent" {
  if (
    error instanceof TypeError ||
    error instanceof RangeError ||
    error instanceof SyntaxError
  ) {
    return "permanent";
  }
  const message = error instanceof Error ? error.message : String(error ?? "");
  if (
    /unsupported|invalid voice|empty text|not supported|bad request|HTTP 40[04]|HTTP 422/i.test(
      message,
    )
  ) {
    return "permanent";
  }
  return "temporary";
}

export function sanitizeMediaError(error: unknown, fallback: string) {
  const raw = error instanceof Error ? error.message : "";
  const clean = raw
    .replace(/https?:\/\/\S+/gi, "[url]")
    .replace(/\s+/g, " ")
    .trim();
  return (clean || fallback).slice(0, 240);
}

export function mergeAudioClips(
  existing: NonNullable<StudyCard["audio"]> = [],
  incoming: NonNullable<StudyCard["audio"]> = [],
): NonNullable<StudyCard["audio"]> {
  const merged: NonNullable<StudyCard["audio"]> = [];
  const seen = new Set<string>();
  for (const clip of [...existing, ...incoming]) {
    const key = `${clip.role}:${clip.exampleIndex ?? 0}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(clip);
  }
  return merged;
}

export function isCardMediaRecoverable(
  card: Pick<StudyCard, "mediaCheckpoint" | "audioStatus" | "audio">,
  medium: "image" | "audio",
): boolean {
  const checkpoint = card.mediaCheckpoint;
  if (!checkpoint) return false;
  const recovery =
    medium === "audio" ? checkpoint.audioRecovery : checkpoint.imageRecovery;
  if (recovery) {
    if (TERMINAL_MEDIA_STATES.has(recovery.state)) return false;
    return (
      recovery.attempts < (recovery.maxAttempts ?? DEFAULT_MEDIA_MAX_ATTEMPTS)
    );
  }
  if (medium === "audio") {
    if (!checkpoint.audio) return true;
    // Historical cards created before Phase 6 marked partial audio as audio=true.
    return card.audioStatus === "partial" && (card.audio?.length ?? 0) < 3;
  }
  return !checkpoint.image;
}

export function isCardMediaDue(
  card: Pick<StudyCard, "mediaCheckpoint" | "audioStatus" | "audio">,
  medium: "image" | "audio",
  now = Date.now(),
): boolean {
  if (!isCardMediaRecoverable(card, medium)) return false;
  const recovery =
    medium === "audio"
      ? card.mediaCheckpoint?.audioRecovery
      : card.mediaCheckpoint?.imageRecovery;
  if (!recovery?.nextRetryAt) return true;
  const dueAt = Date.parse(recovery.nextRetryAt);
  return Number.isNaN(dueAt) || now >= dueAt;
}

export interface DeckDetail extends DeckSummary {
  cards: StudyCard[];
  dueIds: string[];
  newIds: string[];
  reviewStates: Record<string, number>;
  sourceUrl: string | null;
}
