import { z } from "zod";
import type { LanguageModelProvider } from "../domain/providers.ts";
import {
  alignmentStart,
  readerAlignmentSchema,
  translationBatchSize,
  type PreparedSentence,
  type ReaderSentence,
} from "../domain/reader-translation.ts";
import { resolvePromptSpec } from "../../prompts/registry.mjs";
import {
  COMMON_SYSTEM_PROMPT,
  runStructured,
} from "./generation/model-requests.ts";

export async function translateReaderSentences(
  provider: LanguageModelProvider,
  sentences: ReaderSentence[],
  signal: AbortSignal,
  mode: "aligned" | "plain" = "aligned",
) {
  const base = {
    id: z.number().int().min(1).max(translationBatchSize),
    translation: z.string().trim().min(1).max(1200),
  };
  const schema = z.object({
    sentences: z
      .array(
        mode === "aligned"
          ? z.object({
              ...base,
              alignments: z.array(readerAlignmentSchema).max(8),
            })
          : z.object(base),
      )
      .max(translationBatchSize),
  });
  const raw = await runStructured(
    provider,
    schema,
    `${COMMON_SYSTEM_PROMPT} Translate only the numbered English sentences into Spanish.`,
    {
      alignments: mode === "aligned",
      sentences: sentences.map(({ text }, index) => ({ id: index + 1, text })),
    },
    signal,
    z.toJSONSchema(schema),
    resolvePromptSpec("readerSentences"),
  );
  const entries = new Map<number, PreparedSentence>();
  for (const entry of raw.sentences) {
    const source = sentences[entry.id - 1]?.text;
    if (!source || entries.has(entry.id)) continue;
    if (
      source.toLowerCase() === entry.translation.toLowerCase() &&
      /\s/u.test(source)
    )
      continue;
    const parsed = readerAlignmentSchema
      .array()
      .safeParse("alignments" in entry ? entry.alignments : []);
    entries.set(entry.id, {
      translation: entry.translation,
      alignments: parsed.success
        ? parsed.data.filter(({ form }) => alignmentStart(source, form) >= 0)
        : [],
    });
  }
  return { entries, responseBytes: Buffer.byteLength(JSON.stringify(raw)) };
}
