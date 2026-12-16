import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { env, pipeline } from "@huggingface/transformers";

const TRANSLATOR_MODEL = "Xenova/opus-mt-en-es";

type TranslatorFn = (
  text: string,
  options?: { max_new_tokens?: number },
) => Promise<Array<{ translation_text: string }>>;

let translatorPromise: Promise<TranslatorFn> | undefined;
let translationTail: Promise<unknown> = Promise.resolve();

async function loadTranslator(): Promise<TranslatorFn> {
  translatorPromise ??= (async () => {
    const cache = join(
      resolve(process.env.APP_DATA_DIR || "./data/local"),
      "translator",
    );
    await mkdir(cache, { recursive: true });
    env.cacheDir = cache;
    const pipe = await pipeline("translation", TRANSLATOR_MODEL, {
      dtype: "q8",
    });
    return pipe as unknown as TranslatorFn;
  })().catch((error) => {
    translatorPromise = undefined;
    throw error;
  });
  return translatorPromise;
}

/**
 * Splits a paragraph into bounded sentence groups (~260 chars) so MarianMT
 * translates every sentence faithfully without hitting token truncation.
 */
export function chunkEnglishForTranslation(paragraph: string, maxChars = 260) {
  const clean = paragraph.replace(/\s+/gu, " ").trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });
  const sentences = [...segmenter.segment(clean)]
    .map((s) => s.segment.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    if (sentence.length > maxChars) {
      if (current) {
        chunks.push(current);
        current = "";
      }
      // Split unusually long run-on sentence at clause boundaries
      const clauses = sentence.split(/(?<=[,;—–:])\s+/u);
      let part = "";
      for (const clause of clauses) {
        if (part && part.length + clause.length + 1 > maxChars) {
          chunks.push(part);
          part = clause;
        } else {
          part = part ? `${part} ${clause}` : clause;
        }
      }
      if (part) chunks.push(part);
      continue;
    }
    if (current && current.length + sentence.length + 1 > maxChars) {
      chunks.push(current);
      current = sentence;
    } else {
      current = current ? `${current} ${sentence}` : sentence;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export function translateEnglishToSpanish(
  paragraph: string,
  signal?: AbortSignal,
): Promise<string> {
  const chunks = chunkEnglishForTranslation(paragraph);
  if (!chunks.length) return Promise.resolve("");

  const run = translationTail.then(async () => {
    signal?.throwIfAborted();
    const translate = await loadTranslator();
    const translated: string[] = [];
    for (const chunk of chunks) {
      signal?.throwIfAborted();
      const result = await translate(chunk, { max_new_tokens: 256 });
      const text = result?.[0]?.translation_text?.trim();
      if (text) translated.push(text);
    }
    return translated.join(" ").replace(/\s+/gu, " ").trim();
  });

  // Keep queue advancing even if one call aborts/fails
  translationTail = run.catch(() => undefined);
  return run;
}
