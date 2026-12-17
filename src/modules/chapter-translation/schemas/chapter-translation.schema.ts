import { z } from "zod";

export const chapterTranslationSchema = z.object({
  chapter: z.number().int().min(0).max(499),
  from: z.number().int().min(0).max(500_000),
});
