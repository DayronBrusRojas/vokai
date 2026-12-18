import { z } from "zod";

export const chapterTranslationSchema = z.object({
  chapter: z.number().int().min(0).max(499),
  /** Reader position: the first missing paragraph from here is translated. */
  from: z.number().int().min(0).max(500_000),
  /** Translate only this many paragraphs from `from` (a single paragraph). */
  limit: z.number().int().min(1).max(20).optional(),
  /** false returns the saved translations immediately. */
  translate: z.boolean().default(true),
});
