"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import type { DeckDetail, StudyCard } from "../../../src/domain/decks";
import { useCardEditorDraft } from "./card-editor/draft";
import { createCardEdits } from "./card-editor/edits";
import { createCardImageActions } from "./card-editor/images";
import { MeaningPanel } from "./card-editor/text-panel";
import { ExamplesPanel } from "./card-editor/examples-panel";
import { PhoneticsPanel } from "./card-editor/phonetics-panel";
import { ImagePanel } from "./card-editor/image-panel";

export function CardEditor({
  deckId,
  card,
  onUpdated,
  onClose,
}: {
  deckId: string;
  card: StudyCard;
  onUpdated: () => Promise<DeckDetail>;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"text" | "examples" | "phonetics" | "image">(
    "text",
  );
  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const draft = useCardEditorDraft(card);
  const request = {
    deckId,
    card,
    onUpdated,
    draft,
    setBusyAction,
    setError,
    setNotice,
  };
  const edits = createCardEdits({ ...request, setSaving });
  const imageActions = createCardImageActions(request);

  return (
    <div className="editor-shell">
      <div
        className="editor-tabs"
        role="tablist"
        aria-label="Secciones de la tarjeta"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "text"}
          className={tab === "text" ? "tab active" : "tab"}
          onClick={() => setTab("text")}
        >
          Significado y contexto
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "examples"}
          className={tab === "examples" ? "tab active" : "tab"}
          onClick={() => setTab("examples")}
        >
          Ejemplos ({draft.examples.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "phonetics"}
          className={tab === "phonetics" ? "tab active" : "tab"}
          onClick={() => setTab("phonetics")}
        >
          Fonética y audio
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "image"}
          className={tab === "image" ? "tab active" : "tab"}
          onClick={() => setTab("image")}
        >
          Imagen conceptual
        </button>
      </div>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="notice" role="status">
          <Check size={14} /> {notice}
        </p>
      )}

      {tab === "text" && (
        <MeaningPanel
          draft={draft}
          actions={edits}
          saving={saving}
          busyAction={busyAction}
          card={card}
          onClose={onClose}
        />
      )}
      {tab === "examples" && (
        <ExamplesPanel
          draft={draft}
          actions={edits}
          saving={saving}
          busyAction={busyAction}
        />
      )}
      {tab === "phonetics" && (
        <PhoneticsPanel
          draft={draft}
          actions={edits}
          saving={saving}
          busyAction={busyAction}
          card={card}
          deckId={deckId}
        />
      )}
      {tab === "image" && (
        <ImagePanel
          draft={draft}
          actions={imageActions}
          busyAction={busyAction}
          card={card}
          deckId={deckId}
        />
      )}
    </div>
  );
}
