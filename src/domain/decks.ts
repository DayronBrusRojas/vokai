import { z } from "zod";
import { cardSchema, requestSchema } from "./contracts.ts";

export const voiceIdSchema = z.enum([
  "af_heart",
  "am_michael",
  "bf_emma",
  "bm_george",
]);

export const createDeckSchema = requestSchema
  .pick({ source: true, level: true, maxCards: true })
  .extend({
    maxCards: z.number().int().min(1).max(12),
    title: z.string().trim().min(1).max(100),
    requestId: z.uuid(),
    voice: voiceIdSchema.default("af_heart"),
    speed: z.number().min(0.75).max(1.25).default(1),
  });

export const ratingSchema = z.enum(["again", "hard", "good", "easy"]);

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
  extracting: "Analizando contenido",
  mining: "Identificando vocabulario",
  enriching: "Preparando significados y ejemplos",
  phonetics: "Analizando pronunciación",
  images: "Buscando imágenes",
  audio: "Generando pronunciaciones",
  saving: "Construyendo deck",
  completed: "Completado",
  error: "Error recuperable",
} as const;

export type DeckInput = z.infer<typeof createDeckSchema>;
export type Rating = z.infer<typeof ratingSchema>;
export type EditCard = z.infer<typeof editCardSchema>;
export type Stage = keyof typeof stages;
export type VoiceId = z.infer<typeof voiceIdSchema>;

export const studyCardSchema = cardSchema.and(
  z.object({
    difficulty: z.enum(["low", "medium", "high"]),
    tags: z.array(z.string()).max(8),
    imageStatus: z.enum(["attached", "unavailable", "omitted"]),
    audioStatus: z.enum(["ready", "partial", "unavailable"]),
  }),
);
export type StudyCard = z.infer<typeof studyCardSchema>;

export interface DeckMetrics {
  extractMs?: number;
  miningMs?: number;
  llmEnrichMs?: number;
  translationMs?: number;
  phoneticsMs?: number;
  imageMs?: number;
  audioMs?: number;
  timeToFirstCardMs?: number;
  totalMs?: number;
  cardsCompleted: number;
  audiosGenerated: number;
  imagesFound: number;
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
}

export interface DeckSummary {
  id: string;
  title: string;
  level: DeckInput["level"];
  stage: Stage;
  progress: DeckProgress;
  total: number;
  newCount: number;
  due: number;
  error: string | null;
}

export interface DeckDetail extends DeckSummary {
  cards: StudyCard[];
  dueIds: string[];
  newIds: string[];
  sourceUrl: string | null;
}
