"use client";

import { useEffect, useState } from "react";
import { type Stage } from "../../../../src/domain/decks";
import {
  analysisStages,
  type AnalysisView,
} from "../../../../src/domain/document";
import { Check } from "lucide-react";

export const isTerminalStage = (stage: Stage) =>
  stage === "completed" ||
  stage === "error" ||
  stage === "paused" ||
  stage === "cancelled";

export function AnalysisProgress({
  status,
  startedAt,
}: {
  status?: AnalysisView;
  startedAt: number;
}) {
  const [now, setNow] = useState(startedAt);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const steps = Object.entries(analysisStages).filter(
    ([stage]) => stage !== "done",
  );
  const active = steps.findIndex(
    ([stage]) => stage === (status?.stage ?? "queued"),
  );
  const start = status?.startedAt ? Date.parse(status.startedAt) : startedAt;
  const elapsed = Math.max(0, Math.floor((now - start) / 1000));
  return (
    <section className="analysis-progress" aria-label="Progreso del análisis">
      <div className="learning-actions">
        <strong role="status">
          {steps[active]?.[1] ?? "Preparando el análisis"}
        </strong>
        <small className="muted">
          {Math.floor(elapsed / 60)} min {elapsed % 60} s
        </small>
      </div>
      <progress aria-label="Analizando la lectura" />
      <ol className="stepper">
        {steps.map(([stage, label], index) => (
          <li
            key={stage}
            className={`step ${index < active ? "done" : index === active ? "active" : ""}`}
            aria-current={index === active ? "step" : undefined}
          >
            <span className="step-dot" aria-hidden="true">
              {index < active ? <Check size={12} strokeWidth={2.5} /> : "·"}
            </span>
            <span>{label}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
