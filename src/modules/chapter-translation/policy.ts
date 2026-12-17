/** One response of the whole-chapter translation. */
export type ChapterTranslationSlice = {
  /** Spanish text by original paragraph index. */
  translations: Record<number, string>;
  /** Paragraph to continue from, or null when the chapter is complete. */
  next: number | null;
  total: number;
};
