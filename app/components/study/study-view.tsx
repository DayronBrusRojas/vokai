"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, SlidersHorizontal } from "lucide-react";
import type { DeckDetail, StudyCard } from "../../../src/domain/decks";
import {
  DEFAULT_PREFS,
  StudyPrefsPanel,
  loadStudyPrefs,
  saveStudyPrefs,
  type StudyPrefs,
} from "./session/study-prefs";
import { useStudyReview } from "./session/use-study-review";
import { useStudyAudio } from "./session/use-study-audio";
import {
  RATINGS,
  StudyCompletion,
  StudyControls,
} from "./session/study-controls";
import { Flashcard } from "./session/flashcard";

export function StudyView({
  deck,
  onBack,
  onCompleted,
  onEdit,
  editing,
  ids,
  practice,
  onReadSource,
}: {
  deck: DeckDetail;
  onBack: () => void;
  onCompleted: () => Promise<DeckDetail>;
  onEdit?: (cardId: string) => void;
  editing: boolean;
  ids: string[];
  practice: boolean;
  onReadSource: (
    id: string,
    reference?: NonNullable<StudyCard["readingReference"]>,
  ) => void;
}) {
  const queue = ids;
  const [index, setIndex] = useState(0);
  const [reveal, setReveal] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [prefs, setPrefs] = useState(DEFAULT_PREFS);
  const [prefsReady, setPrefsReady] = useState(false);
  const studyContainerRef = useRef<HTMLDivElement | null>(null);

  const card = deck.cards.find((value) => value.id === queue[index]);
  const cardId = card?.id;
  const clipKeys = card?.audio?.map((clip) => clip.assetKey).join(",");
  const otherMeanings = card
    ? [
        ...new Set(
          deck.cards
            .filter(
              (entry) =>
                entry.lemma.toLowerCase() === card.lemma.toLowerCase() &&
                entry.senseId !== card.senseId &&
                entry.translation !== card.translation,
            )
            .map((entry) => entry.translation),
        ),
      ]
    : [];
  const remaining = { new: 0, learning: 0, review: 0 };
  for (const id of queue.slice(index)) {
    const state = deck.reviewStates[id];
    remaining[
      state === undefined ? "new" : state === 0 ? "learning" : "review"
    ]++;
  }
  const sourceUrl =
    card?.sourceUrl === undefined ? deck.sourceUrl : card.sourceUrl;
  useEffect(() => {
    // Browser-only preferences load after hydration.
    const timer = setTimeout(() => {
      setPrefs(loadStudyPrefs(deck.id));
      setPrefsReady(true);
    }, 0);
    return () => clearTimeout(timer);
  }, [deck.id]);

  const audio = useStudyAudio({
    containerRef: studyContainerRef,
    prefs,
    prefsReady,
    cardId,
    clipKeys,
    reveal,
    editing,
  });
  const { stop, setBlocked } = audio;

  const revealCard = useCallback(() => {
    stop();
    setBlocked(false);
    setReveal(true);
  }, [stop, setBlocked]);

  const advance = useCallback(() => {
    setBlocked(false);
    setReveal(false);
    setIndex((current) => current + 1);
  }, [setBlocked]);

  const review = useStudyReview({
    deckId: deck.id,
    reviewStates: deck.reviewStates,
    card,
    enabled: reveal && !editing && !practice,
    paused: editing || showPrefs,
    onRated: advance,
    onCompleted,
    stopAudio: stop,
  });
  const { rate, isSending } = review;

  function updatePref<K extends keyof StudyPrefs>(
    key: K,
    value: StudyPrefs[K],
  ) {
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    saveStudyPrefs(deck.id, next);
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (
        editing ||
        event.repeat ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      )
        return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (
        target?.isContentEditable ||
        target?.closest("input, textarea, select")
      ) {
        return;
      }
      if (event.key === "Escape" && !isSending()) {
        event.preventDefault();
        if (showPrefs) setShowPrefs(false);
        else onBack();
        return;
      }
      if (!card) return;

      if (!reveal && (event.code === "Space" || event.key === "Enter")) {
        if (target?.closest("button, a, summary")) return;
        event.preventDefault();
        revealCard();
        return;
      }

      if (reveal && !practice) {
        const match = RATINGS.find((r) => r.key === event.key);
        if (match) {
          event.preventDefault();
          void rate(match.rating);
          return;
        }
      }

      const lower = event.key.toLowerCase();
      if (lower === "e" && onEdit && !isSending()) {
        event.preventDefault();
        onEdit(card.id);
      }
      if (lower === "r" || lower === "a" || lower === "s") {
        const scope = studyContainerRef.current;
        if (!scope) return;
        const buttons = scope.querySelectorAll<HTMLButtonElement>(".audio-btn");
        const button =
          lower === "s"
            ? scope.querySelector<HTMLButtonElement>(
                '[data-audio-role="source"] .audio-btn',
              )
            : buttons[0];
        if (button) {
          event.preventDefault();
          button.click();
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    card,
    reveal,
    rate,
    isSending,
    editing,
    onBack,
    onEdit,
    showPrefs,
    practice,
    revealCard,
  ]);

  return (
    <div ref={studyContainerRef} className="study-shell" hidden={editing}>
      <p className="visually-hidden" role="status" aria-atomic="true">
        {card ? (
          <>
            <span lang="en">{card.originalForm}</span>
            {reveal && ` · ${card.translation}`}
          </>
        ) : (
          "Sesión terminada."
        )}
      </p>
      <div className="study-topbar">
        <button type="button" className="back icon-btn" onClick={onBack}>
          <ArrowLeft size={15} />
          <span>
            {deck.title}
            {practice ? " · Práctica" : ""}
          </span>
        </button>
        <button
          type="button"
          className={`secondary icon-btn ${showPrefs ? "is-active" : ""}`}
          aria-expanded={showPrefs}
          onClick={() => setShowPrefs(!showPrefs)}
        >
          <SlidersHorizontal size={15} />
          <span>Preferencias</span>
        </button>
      </div>

      {showPrefs && <StudyPrefsPanel prefs={prefs} onChange={updatePref} />}
      {card ? (
        <>
          <Flashcard
            key={card.id}
            card={card}
            deckId={deck.id}
            prefs={prefs}
            reveal={reveal}
            audio={audio}
            otherMeanings={otherMeanings}
            sourceUrl={sourceUrl}
            onReveal={revealCard}
            onReadSource={onReadSource}
          />
          <StudyControls
            index={index}
            total={queue.length}
            remaining={remaining}
            practice={practice}
            reveal={reveal}
            interval={deck.reviewStates[card.id] ?? 0}
            review={review}
            onEdit={onEdit ? () => onEdit(card.id) : undefined}
            onReveal={revealCard}
            onNext={() => {
              stop();
              advance();
            }}
          />
        </>
      ) : (
        <StudyCompletion
          deck={deck}
          practice={practice}
          studied={index}
          total={queue.length}
          nextDue={review.nextDue}
          onBack={onBack}
          onRead={onReadSource}
        />
      )}
    </div>
  );
}
