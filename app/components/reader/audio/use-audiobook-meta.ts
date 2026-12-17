import { useRef, useCallback } from "react";
import type { AudiobookSettings } from "./audiobook-options";
export type ParagraphMeta = { audioUrl: string; spanishText: string | null };
export function useAudiobookMeta(chapter: number, endpoint: string) {
  const metaCache = useRef(new Map<string, ParagraphMeta>());
  const fetchMeta = useCallback(
    async (
      paragraphIndex: number,
      cfg: AudiobookSettings,
      signal?: AbortSignal,
    ) => {
      const voice = cfg.lang === "es" ? cfg.voiceEs : cfg.voiceEn;
      const speed = cfg.speed.toFixed(2);
      const cacheKey = `${chapter}:${paragraphIndex}:${cfg.lang}:${voice}:${speed}`;
      const cached = metaCache.current.get(cacheKey);
      if (cached) return cached;
      const url = `${endpoint}/audiobook?chapter=${chapter}&paragraph=${paragraphIndex}&lang=${cfg.lang}&voice=${voice}&speed=${speed}&mode=meta`;
      const response = await fetch(url, { cache: "no-store", signal });
      const data = (await response.json().catch(() => ({}))) as Partial<
        ParagraphMeta & { error: string }
      >;
      if (!response.ok) {
        throw new Error(data.error || "La lectura no está disponible.");
      }
      if (!data.audioUrl) {
        throw new Error(
          "No pudimos generar el audio en español para este párrafo.",
        );
      }
      const meta = {
        audioUrl: data.audioUrl,
        spanishText: data.spanishText ?? null,
      };
      metaCache.current.set(cacheKey, meta);
      return meta;
    },
    [chapter, endpoint],
  );

  return fetchMeta;
}
