"use client";

import { DeckSelect } from "../../decks/deck-select";
import { LearningSwitch } from "../../ui/learning-controls";
import { ReadingFilePicker } from "../../reader/library/reading-file-picker";
import { useEffect, useState, type FormEvent } from "react";
import { maxGeneratedCards, type DeckSummary } from "../../../../src/domain/decks";
import { maxPastedCharacters } from "../../../../src/domain/contracts";
import { DocumentPreview } from "../../decks/document-preview";
import {
  candidateKey,
  isUsable,
  type AnalysisView,
} from "../../../../src/domain/document";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { SelectMenu } from "../../ui/select-menu";
import { errorMessage, request } from "../request";
import { AnalysisProgress } from "./analysis-progress";

const analysisSessionKey = "vokai-document-analysis";

const LEVEL_OPTIONS = [
  { value: "A1", label: "A1 · Principiante" },
  { value: "A2", label: "A2 · Básico" },
  { value: "B1", label: "B1 · Intermedio" },
  { value: "B2", label: "B2 · Intermedio alto" },
  { value: "C1", label: "C1 · Avanzado" },
  { value: "C2", label: "C2 · Maestría" },
];

const VOICE_OPTIONS = [
  { value: "", label: "Usar mi preferencia de Ajustes" },
  { value: "af_heart", label: "Estados Unidos · Heart" },
  { value: "am_michael", label: "Estados Unidos · Michael" },
  { value: "bf_emma", label: "Reino Unido · Emma" },
  { value: "bm_george", label: "Reino Unido · George" },
];

const SPEED_OPTIONS = [
  { value: "0.85", label: "0,85× (más pausada)" },
  { value: "1", label: "1× (natural)" },
  { value: "1.15", label: "1,15× (ágil)" },
];

export function CreateForm({
  library,
  targetDeckId,
  onTarget,
  urlEnabled,
  busy,
  onSubmit,
  error,
  onBack,
  onAgentSettings,
}: {
  library: DeckSummary[];
  targetDeckId: string;
  onTarget: (id: string) => void;
  urlEnabled: boolean;
  busy: boolean;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  error: string;
  onBack: () => void;
  onAgentSettings: () => void;
}) {
  const [kind, setKind] = useState<"text" | "url" | "file">(
    urlEnabled ? "url" : "text",
  );
  const [inspectSource, setInspectSource] = useState(false);
  const [count, setCount] = useState(10);
  const [url, setUrl] = useState("");
  const [level, setLevel] = useState("B1");
  const [voice, setVoice] = useState("");
  const [speed, setSpeed] = useState("1");
  const [analysisId, setAnalysisId] = useState("");
  const [analysis, setAnalysis] = useState<AnalysisView>();
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisStart, setAnalysisStart] = useState(0);
  const [analysisPoll, setAnalysisPoll] = useState(0);
  const [analysisError, setAnalysisError] = useState("");
  const [included, setIncluded] = useState<string[]>([]);
  const result = analysis?.result;
  const canGenerate =
    kind !== "url" ||
    !inspectSource ||
    Boolean(result && isUsable(result.state) && included.length);
  const maxAllowed =
    kind === "url" && inspectSource
      ? Math.min(maxGeneratedCards, included.length)
      : maxGeneratedCards;
  const requested = canGenerate ? Math.min(count, maxAllowed) : count;

  useEffect(() => {
    if (!urlEnabled) return;
    const timer = setTimeout(() => {
      try {
        const initial = sessionStorage.getItem("vokai-start-url");
        if (initial) {
          sessionStorage.removeItem("vokai-start-url");
          setUrl(initial);
        }
      } catch {
        /* The form also works without browser storage. */
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [urlEnabled]);

  useEffect(() => {
    if (!urlEnabled || !inspectSource) return;
    let live = true;
    try {
      const saved = sessionStorage.getItem(analysisSessionKey);
      if (saved) {
        void request<AnalysisView & { url: string; level: string }>(
          `/api/analysis?id=${encodeURIComponent(saved)}`,
        )
          .then((status) => {
            if (!live) return;
            setUrl(status.url);
            setLevel(status.level);
            setAnalysis(status);
            setIncluded(status.result?.candidates.map(candidateKey) ?? []);
            setAnalysisStart(Date.now());
            setAnalyzing(status.stage !== "done");
            setAnalysisId(status.id);
          })
          .catch(() => {});
      }
    } catch {
      /* The form also works without browser storage. */
    }
    return () => {
      live = false;
    };
  }, [urlEnabled, inspectSource]);

  useEffect(() => {
    if (!analysisId) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const pollStarted = Date.now();
    async function poll() {
      try {
        const status = await request<AnalysisView>(
          `/api/analysis?id=${analysisId}`,
        );
        if (!live) return;
        setAnalysis(status);
        if (status.stage === "done") {
          setIncluded(status.result?.candidates.map(candidateKey) ?? []);
          setAnalyzing(false);
        } else if (Date.now() - pollStarted > 12 * 60_000) {
          setAnalysisError(
            "El análisis aún no termina. Comprueba que el worker esté activo y pulsa Consultar análisis.",
          );
          setAnalyzing(false);
        } else {
          timer = setTimeout(poll, 1500);
        }
      } catch (failure) {
        if (live) {
          setAnalyzing(false);
          setAnalysisError(errorMessage(failure));
        }
      }
    }
    void poll();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [analysisId, analysisPoll]);

  function resetAnalysis() {
    setAnalysisId("");
    setAnalysis(undefined);
    setIncluded([]);
    setAnalysisError("");
    try {
      sessionStorage.removeItem(analysisSessionKey);
    } catch {
      /* Optional browser storage. */
    }
  }

  async function startAnalysis() {
    if (analysisId && !result) {
      setAnalysisError("");
      setAnalyzing(true);
      setAnalysisPoll((value) => value + 1);
      return;
    }
    resetAnalysis();
    setAnalysisStart(Date.now());
    setAnalyzing(true);
    try {
      const response = await request<{ id: string }>("/api/analysis", "POST", {
        url,
        level,
        refresh: Boolean(result),
      });
      setAnalysisId(response.id);
      try {
        sessionStorage.setItem(analysisSessionKey, response.id);
      } catch {
        /* Optional browser storage. */
      }
    } catch (failure) {
      setAnalysisError(errorMessage(failure));
      setAnalyzing(false);
    }
  }

  return (
    <>
      <button type="button" className="back icon-btn" onClick={onBack}>
        <ArrowLeft size={15} />
        <span>Mazos</span>
      </button>
      <section className="heading creation-heading">
        <h1>Crea tu mazo</h1>
        <p className="lead">
          Elige algo que quieras leer. Vokai seleccionará vocabulario y
          preparará las tarjetas para que puedas estudiarlo.
        </p>
      </section>

      <form
        className="panel form"
        onSubmit={(event) => {
          if (!canGenerate) {
            event.preventDefault();
            return;
          }
          void onSubmit(event);
        }}
      >
        <div
          className="segmented source-segment"
          role="group"
          aria-label="Tipo de fuente"
        >
          <input type="hidden" name="sourceKind" value={kind} />
          {urlEnabled && (
            <button
              type="button"
              className={kind === "url" ? "seg-btn active" : "seg-btn"}
              aria-pressed={kind === "url"}
              disabled={analyzing}
              onClick={() => setKind("url")}
            >
              Enlace
            </button>
          )}
          <button
            type="button"
            className={kind === "text" ? "seg-btn active" : "seg-btn"}
            aria-pressed={kind === "text"}
            disabled={analyzing}
            onClick={() => setKind("text")}
          >
            Texto
          </button>
          <button
            type="button"
            className={kind === "file" ? "seg-btn active" : "seg-btn"}
            aria-pressed={kind === "file"}
            disabled={analyzing}
            onClick={() => setKind("file")}
          >
            Documento
          </button>
        </div>

        {kind === "text" ? (
          <label>
            Texto en inglés
            <textarea
              name="source"
              rows={7}
              placeholder="Párrafo, escena o capítulo…"
              minLength={20}
              maxLength={maxPastedCharacters}
              required
            />
            <small>De 20 a 60.000 caracteres.</small>
          </label>
        ) : kind === "file" ? (
          <div>
            <ReadingFilePicker disabled={busy} />
            <small>
              El mazo se prepara con los primeros 60.000 caracteres.
            </small>
          </div>
        ) : (
          <label>
            Enlace a la lectura
            <input
              name="source"
              type="url"
              value={url}
              readOnly={analyzing}
              onChange={(event) => {
                setUrl(event.target.value);
                resetAnalysis();
              }}
              placeholder="https://…"
              maxLength={2048}
              required
            />
            <small>
              Si la página requiere iniciar sesión, pega un fragmento o sube el
              archivo.
            </small>
          </label>
        )}

        <div className="form-grid">
          <SelectMenu
            label="Tu nivel de inglés"
            name="level"
            value={level}
            disabled={analyzing}
            options={LEVEL_OPTIONS}
            onChange={(next) => {
              setLevel(next);
              resetAnalysis();
            }}
          />
        </div>

        {kind === "url" && (
          <LearningSwitch
            checked={inspectSource}
            disabled={analyzing}
            onChange={setInspectSource}
          >
            Revisar y elegir vocabulario
          </LearningSwitch>
        )}
        {kind === "url" && inspectSource && (
          <>
            {analyzing && (
              <AnalysisProgress status={analysis} startedAt={analysisStart} />
            )}
            {analysisError && (
              <p className="alert" role="alert">
                {analysisError}
              </p>
            )}
            {analysisError.includes("Tus agentes") && (
              <button
                type="button"
                className="secondary"
                onClick={onAgentSettings}
              >
                Abrir Tus agentes
              </button>
            )}
            {!analyzing && (
              <div className="learning-actions">
                <button
                  type="button"
                  className="secondary"
                  disabled={!url.trim() || busy}
                  onClick={() => void startAnalysis()}
                >
                  {result
                    ? "Volver a analizar"
                    : analysisId
                      ? "Consultar análisis"
                      : "Analizar lectura"}
                </button>
                {((result && !isUsable(result.state)) || analysisError) && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={() => setKind("text")}
                  >
                    Pegar texto
                  </button>
                )}
              </div>
            )}
            {result && (
              <DocumentPreview
                result={result}
                included={included}
                knownLemmas={analysis?.knownLemmas}
                onSelect={setIncluded}
                onToggle={(key) =>
                  setIncluded((current) =>
                    current.includes(key)
                      ? current.filter((item) => item !== key)
                      : [...current, key],
                  )
                }
              />
            )}
            {canGenerate && (
              <>
                <input type="hidden" name="analysisId" value={analysisId} />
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
                    : `Se solicitarán hasta ${requested} tarjetas.`}{" "}
                </p>
              </>
            )}
          </>
        )}

        {canGenerate && (
          <>
            <DeckSelect
              decks={library}
              label="Mazo de destino"
              empty="Crear un mazo nuevo"
              name="targetDeckId"
              value={targetDeckId}
              onChange={onTarget}
            />
            {!targetDeckId && (
              <label>
                Nombre del mazo
                <input
                  name="title"
                  key={result?.title ?? "manual-title"}
                  defaultValue={result?.title?.slice(0, 100) ?? ""}
                  placeholder="Ej. Capítulo 3 · La puerta del farol"
                  maxLength={100}
                />
              </label>
            )}
          </>
        )}

        {canGenerate && (
          <label>
            Cantidad de tarjetas (hasta {maxAllowed})
            <div className="count-picker">
              {[...new Set([10, 25, 30, 50, 70, 100, maxAllowed])]
                .filter((preset) => preset <= maxAllowed)
                .map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={`pill-btn ${requested === preset ? "active" : ""}`}
                    aria-pressed={requested === preset}
                    onClick={() => setCount(preset)}
                  >
                    {preset === maxAllowed
                      ? kind === "url" && inspectSource
                        ? `${preset} · Todos los disponibles`
                        : `${preset} · Límite actual`
                      : preset === 10
                        ? "10 · Rápido"
                        : String(preset)}
                  </button>
                ))}
              <input
                name="count"
                type="number"
                min={1}
                max={maxAllowed}
                value={requested}
                onChange={(e) =>
                  setCount(
                    Math.max(
                      1,
                      Math.min(maxAllowed, Number(e.target.value) || 1),
                    ),
                  )
                }
                aria-label="Cantidad exacta de tarjetas"
                required
              />
            </div>
          </label>
        )}

        {canGenerate && (
          <>
            <details>
              <summary>Opciones avanzadas</summary>
              <div className="form-grid">
                <SelectMenu
                  label="Voz de pronunciación"
                  name="voice"
                  value={voice}
                  options={VOICE_OPTIONS}
                  onChange={setVoice}
                />
                <SelectMenu
                  label="Velocidad de pronunciación"
                  name="speed"
                  value={speed}
                  options={SPEED_OPTIONS}
                  onChange={setSpeed}
                />
              </div>
            </details>

            {error && (
              <p className="alert" role="alert">
                {error}
              </p>
            )}
            {error.includes("Tus agentes") && (
              <button
                type="button"
                className="secondary"
                onClick={onAgentSettings}
              >
                Abrir Tus agentes
              </button>
            )}

            <button type="submit" className="primary icon-btn" disabled={busy}>
              <span>{busy ? "Preparando…" : "Crear mi mazo"}</span>
              <ArrowRight size={16} strokeWidth={2.5} />
            </button>
          </>
        )}
      </form>
    </>
  );
}
