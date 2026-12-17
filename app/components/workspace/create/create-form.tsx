"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  maxGeneratedCards,
  type DeckSummary,
} from "../../../../src/domain/decks";
import { isUsable } from "../../../../src/domain/document";
import { DeckSelect } from "../../decks/deck-select";
import { LearningSwitch } from "../../ui/learning-controls";
import { SelectMenu } from "../../ui/select-menu";
import {
  AdvancedVoiceOptions,
  CardCountPicker,
  LEVEL_OPTIONS,
  SourceInput,
  SourceKindToggle,
  type SourceKind,
} from "./create-fields";
import { UrlReview } from "./url-review";
import { useUrlAnalysis } from "./use-url-analysis";

function AgentAlert({
  error,
  onAgentSettings,
}: {
  error: string;
  onAgentSettings: () => void;
}) {
  if (!error) return null;
  return (
    <>
      <p className="alert" role="alert">
        {error}
      </p>
      {error.includes("Tus agentes") && (
        <button type="button" className="secondary" onClick={onAgentSettings}>
          Abrir Tus agentes
        </button>
      )}
    </>
  );
}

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
  const [kind, setKind] = useState<SourceKind>(urlEnabled ? "url" : "text");
  const [inspect, setInspect] = useState(false);
  const [count, setCount] = useState(10);
  const review = useUrlAnalysis(urlEnabled, inspect);
  const { result, included } = review;
  const reviewing = kind === "url" && inspect;
  const canGenerate =
    !reviewing || Boolean(result && isUsable(result.state) && included.length);
  const maxAllowed = reviewing
    ? Math.min(maxGeneratedCards, included.length)
    : maxGeneratedCards;
  const requested = canGenerate ? Math.min(count, maxAllowed) : count;

  return (
    <>
      <button type="button" className="back icon-btn" onClick={onBack}>
        <ArrowLeft size={15} />
        <span>Mazos</span>
      </button>
      <section className="heading creation-heading">
        <h1>Crea tu mazo</h1>
      </section>

      <form
        className="panel form"
        onSubmit={(event) => {
          if (canGenerate) onSubmit(event);
          else event.preventDefault();
        }}
      >
        <SourceKindToggle
          kind={kind}
          urlEnabled={urlEnabled}
          disabled={review.analyzing}
          onChange={setKind}
        />
        <SourceInput
          kind={kind}
          busy={busy}
          url={review.url}
          locked={review.analyzing}
          onUrl={(url) => {
            review.setUrl(url);
            review.reset();
          }}
        />
        <div className="form-grid">
          <SelectMenu
            label="Tu nivel de inglés"
            name="level"
            value={review.level}
            disabled={review.analyzing}
            options={LEVEL_OPTIONS}
            onChange={(next) => {
              review.setLevel(next);
              review.reset();
            }}
          />
        </div>

        {kind === "url" && (
          <LearningSwitch
            checked={inspect}
            disabled={review.analyzing}
            onChange={setInspect}
          >
            Revisar y elegir vocabulario
          </LearningSwitch>
        )}
        {reviewing && (
          <UrlReview
            review={review}
            busy={busy}
            canGenerate={canGenerate}
            count={count}
            requested={requested}
            onPasteText={() => setKind("text")}
            onAgentSettings={onAgentSettings}
          />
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
            <CardCountPicker
              max={maxAllowed}
              requested={requested}
              reviewing={reviewing}
              onChange={setCount}
            />
            <AdvancedVoiceOptions />
            <AgentAlert error={error} onAgentSettings={onAgentSettings} />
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
