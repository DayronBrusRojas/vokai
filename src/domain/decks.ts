import { z } from "zod";
import { cardSchema, requestSchema } from "./contracts.ts";

export const createDeckSchema = requestSchema
  .pick({ source: true, level: true, maxCards: true })
  .extend({
    maxCards: z.number().int().min(1).max(12),
    title: z.string().trim().min(1).max(100),
    requestId: z.uuid(),
    voice: z.enum(["af_heart", "bf_emma"]).default("af_heart"),
    speed: z.number().min(0.75).max(1.25).default(1),
  });
export const ratingSchema = z.enum(["again", "hard", "good", "easy"]);
export const editCardSchema = z.object({
  revision: z.number().int().positive(),
  translation: z.string().trim().min(1).max(500),
  sourceTranslation: z.string().trim().min(1).max(600),
  example: z.string().trim().min(1).max(600),
  exampleTranslation: z.string().trim().min(1).max(600),
});

export const stages = {
  queued: "En cola",
  extracting: "Analizando contenido",
  mining: "Identificando vocabulario",
  enriching: "Preparando significados y ejemplos",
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
export const studyCardSchema = cardSchema.and(
  z.object({
    difficulty: z.enum(["low", "medium", "high"]),
    tags: z.array(z.string()).max(8),
    imageStatus: z.enum(["attached", "unavailable", "omitted"]),
    audioStatus: z.enum(["ready", "partial", "unavailable"]),
  }),
);
export type StudyCard = z.infer<typeof studyCardSchema>;

export interface DeckProgress {
  done: number;
  total: number;
}

export interface DeckSummary {
  id: string;
  title: string;
  level: DeckInput["level"];
  stage: Stage;
  progress: DeckProgress;
  total: number;
  due: number;
  error: string | null;
}

export interface DeckDetail extends DeckSummary {
  cards: StudyCard[];
  dueIds: string[];
  sourceUrl: string | null;
}
