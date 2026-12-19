import { useRef, useCallback } from "react";
import {
  narrationRequest,
  type Narration,
} from "../../../../src/modules/preferences/policy";
export type ParagraphMeta = { audioUrl: string; spanishText: string | null };
export function useAudiobookMeta(chapter: number, endpoint: string) {
  const metaCache = useRef(new Map<string, ParagraphMeta>());
  const fetchMeta = useCallback(
    async (paragraphIndex: number, cfg: Narration, signal?: AbortSignal) => {
      const url = narrationRequest(endpoint, chapter, paragraphIndex, cfg);
      const cached = metaCache.current.get(url);
      if (cached) return cached;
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
      signal?.throwIfAborted();
      metaCache.current.set(url, meta);
      return meta;
    },
    [chapter, endpoint],
  );

  return fetchMeta;
}
