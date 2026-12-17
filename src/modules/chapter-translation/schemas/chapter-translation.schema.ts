import { z } from "zod";

export const chapterTranslationSchema = z.object({
  chapter: z.number().int().min(0).max(499),
  from: z.number().int().min(0).max(500_000),
  /** Paragraphs to cover from `from`; omit to continue to the chapter end. */
  limit: z.number().int().min(1).max(500).optional(),
});
