"use client";

import { isUsable } from "../../../../src/domain/document";
import { DocumentPreview } from "../../decks/document-preview";
import { AnalysisProgress } from "./analysis-progress";
import type { UrlAnalysis } from "./use-url-analysis";

function analyzeLabel(review: UrlAnalysis) {
  if (review.result) return "Volver a analizar";
  return review.analysisId ? "Consultar análisis" : "Analizar lectura";
}

/** Analysis status, candidate preview and the hidden fields it submits. */
export function UrlReview({
  review,
  busy,
  canGenerate,
  count,
  requested,
  onPasteText,
  onAgentSettings,
}: {
  review: UrlAnalysis;
  busy: boolean;
  canGenerate: boolean;
  count: number;
  requested: number;
  onPasteText: () => void;
  onAgentSettings: () => void;
}) {
  const { result, error, included } = review;
  return (
    <>
      {review.analyzing && (
        <AnalysisProgress
          status={review.analysis}
          startedAt={review.startedAt}
        />
      )}
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {error.includes("Tus agentes") && (
        <button type="button" className="secondary" onClick={onAgentSettings}>
          Abrir Tus agentes
        </button>
      )}
      {!review.analyzing && (
        <div className="learning-actions">
          <button
            type="button"
            className="secondary"
            disabled={!review.url.trim() || busy}
            onClick={() => void review.start()}
          >
            {analyzeLabel(review)}
          </button>
          {((result && !isUsable(result.state)) || error) && (
            <button type="button" className="secondary" onClick={onPasteText}>
              Pegar texto
            </button>
          )}
        </div>
      )}
      {result && (
        <DocumentPreview
          result={result}
          included={included}
          knownLemmas={review.analysis?.knownLemmas}
          onSelect={review.setIncluded}
          onToggle={review.toggle}
        />
      )}
      {canGenerate && (
        <>
          <input type="hidden" name="analysisId" value={review.analysisId} />
          {included.map((key) => (
            <input
              type="hidden"
              key={key}
              name="selectedCandidates"
              value={key}
            />
          ))}
          <p className="muted">
            {included.length < count
              ? `Se pueden preparar hasta ${included.length} tarjetas con la selección actual.`
              : `Se solicitarán hasta ${requested} tarjetas.`}
          </p>
        </>
      )}
    </>
  );
}
