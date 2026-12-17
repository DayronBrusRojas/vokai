"use client";

import { ArrowUpRight } from "lucide-react";
import { useEffect, useState } from "react";
import type { ReadingView } from "../../../../src/domain/reading";
import { api } from "../reading-api";

type TranslationUsage = {
  cacheHits: number;
  joinedLookups: number;
  executions: number;
  prepared: number;
  model: string | null;
};

function useTranslationUsage(endpoint: string) {
  const [usage, setUsage] = useState<TranslationUsage>();
  useEffect(() => {
    const request = new AbortController();
    void api<TranslationUsage>(
      `${endpoint}/translation`,
      undefined,
      "GET",
      request.signal,
    )
      .then(setUsage)
      .catch(() => {});
    return () => request.abort();
  }, [endpoint]);
  return usage;
}

/** Import coverage, credits and translation usage of the open reading. */
export function ReadingDetails({
  reading,
  endpoint,
}: {
  reading: ReadingView;
  endpoint: string;
}) {
  const usage = useTranslationUsage(endpoint);
  const metadata = reading.metadata;
  if (!metadata) return null;
  const messages = [
    ...metadata.warnings,
    ...metadata.credits,
    ...(metadata.notes ?? []),
  ];
  return (
    <section className="panel reader-metadata">
      {usage && (
        <details>
          <summary>Traducción y consumo</summary>
          <p>
            {usage.prepared} oraciones preparadas · {usage.cacheHits} consultas
            en caché
          </p>
          <p>
            {usage.executions} ejecuciones · {usage.joinedLookups} solicitudes
            agrupadas
          </p>
          <p>
            Modelo: {usage.model ?? "No disponible"} · Tokens: No disponible
          </p>
        </details>
      )}
      <strong>
        {metadata.coverage === "SUCCESS"
          ? "Cobertura completa del texto recuperado"
          : "Cobertura parcial"}
      </strong>
      <p>
        {metadata.recoveredWords} palabras recuperadas · {metadata.words}{" "}
        conservadas · {metadata.uniqueWords} formas diferentes
      </p>
      <p>
        {metadata.paragraphs} párrafos · {metadata.sentences} oraciones ·{" "}
        {Math.ceil(metadata.words / 180)} min · {metadata.excludedBlocks}{" "}
        bloques excluidos
      </p>
      {reading.sourceUrl && (
        <a href={reading.sourceUrl} target="_blank" rel="noreferrer">
          Fuente original{" "}
          <ArrowUpRight className="inline-icon" size="1em" aria-hidden />
        </a>
      )}
      {messages.map((message, index) => (
        <p key={index}>{message}</p>
      ))}
    </section>
  );
}
