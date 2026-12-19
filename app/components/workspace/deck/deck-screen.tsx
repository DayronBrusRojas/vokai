"use client";

import { ArrowLeft } from "lucide-react";
import { isCardMediaRecoverable } from "../../../../src/domain/decks";
import type { DeckDetail, StudyCard } from "../../../../src/domain/decks";
import { DeckGenerationDetails } from "../../agents/generation-usage";
import { MazoDetail } from "../../decks/mazos";
import { MazoOptions } from "../../study/maze-options";
import { GenerationView } from "./generation-view";
import { request } from "../request";

export type GenerationAction = "retry" | "pause" | "cancel" | "retryFailed";

interface DeckScreenProps {
  deck: DeckDetail | undefined;
  error: string;
  busy: boolean;
  onBack: () => void;
  onOpenDeck: (id: string) => void;
  onStudy: (deck: DeckDetail, practiceCount?: number) => void;
  onGenerate: (targetId: string) => void;
  onManual: (targetId: string) => void;
  onExplore: (id: string) => void;
  onRead: (id: string, reference?: StudyCard["readingReference"]) => void;
  onRefresh: (id: string) => Promise<DeckDetail>;
  onGeneration: (action: GenerationAction) => void;
  onCreateNew: () => void;
}

function CompletedDeck({
  deck,
  busy,
  ...actions
}: Omit<DeckScreenProps, "deck" | "error" | "onBack" | "onCreateNew"> & {
  deck: DeckDetail;
}) {
  if (deck.targetDeckId) {
    const target = deck.targetDeckId;
    return (
      <section className="learning-page">
        <h1>Generación completada</h1>
        <button className="primary" onClick={() => actions.onOpenDeck(target)}>
          Abrir mazo de destino
        </button>
      </section>
    );
  }
  const partialMedia = deck.cards.some(
    (card) =>
      isCardMediaRecoverable(card, "image") ||
      isCardMediaRecoverable(card, "audio"),
  );
  const failed = deck.progress.metrics?.failedCandidateKeys?.length ?? 0;
  return (
    <>
      <MazoDetail
        key={`detail-${deck.id}`}
        deck={deck}
        onStudy={() => actions.onStudy(deck)}
        busy={busy}
        onGenerate={() => actions.onGenerate(deck.id)}
        onManual={() => actions.onManual(deck.id)}
        onExplore={() => actions.onExplore(deck.id)}
        onRead={actions.onRead}
        onUpdate={async (title, description) => {
          await request(`/api/decks/${deck.id}`, "PATCH", {
            action: "details",
            title,
            description,
          });
          await actions.onRefresh(deck.id);
        }}
      />
      <MazoOptions
        key={`options-${deck.id}`}
        id={deck.id}
        total={deck.total}
        onPractice={(count) => actions.onStudy(deck, count)}
      />
      <DeckGenerationDetails key={`generation-${deck.id}`} deck={deck} />
      {(failed > 0 || partialMedia) && (
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={() => actions.onGeneration("retryFailed")}
        >
          {failed > 0
            ? `Reintentar ${failed} tarjetas pendientes`
            : "Reintentar multimedia pendiente"}
        </button>
      )}
    </>
  );
}

export function DeckScreen(props: DeckScreenProps) {
  const { deck, error, busy, onBack, onGeneration } = props;
  return (
    <>
      <button type="button" className="back icon-btn" onClick={onBack}>
        <ArrowLeft size={15} />
        <span>Volver a mis mazos</span>
      </button>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {!deck ? (
        !error && <p className="muted">Abriendo mazo…</p>
      ) : deck.stage === "completed" ? (
        <CompletedDeck {...props} deck={deck} />
      ) : (
        <GenerationView
          deck={deck}
          busy={busy}
          onRetry={() => onGeneration("retry")}
          onPause={() => onGeneration("pause")}
          onCancel={() => onGeneration("cancel")}
          onStudy={() => props.onStudy(deck)}
          onCreateNew={props.onCreateNew}
        />
      )}
    </>
  );
}
