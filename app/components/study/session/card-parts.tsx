"use client";

import type { StudyCard } from "../../../../src/domain/decks";
import { targetOffset } from "../../../../src/domain/study-evidence";
import { AudioControl } from "../audio-player";

export const DIFFICULTY_ES: Record<string, string> = {
  low: "Baja",
  medium: "Media",
  high: "Alta",
};

export function Translation({ text, open }: { text: string; open: boolean }) {
  return (
    <details className="flashcard-translation" open={open || undefined}>
      <summary>Traducción</summary>
      <p>{text}</p>
    </details>
  );
}

export function HighlightedSentence({
  text,
  target,
  offset,
}: {
  text: string;
  target: string;
  offset?: number;
}) {
  if (!target.trim()) return <>{text}</>;
  const index =
    offset !== undefined &&
    text.slice(offset, offset + target.length) === target
      ? offset
      : targetOffset(text, target);
  if (index < 0) return <>{text}</>;
  const before = text.slice(0, index);
  const match = text.slice(index, index + target.length);
  const after = text.slice(index + target.length);
  return (
    <>
      {before}
      <mark className="target-mark">{match}</mark>
      {after}
    </>
  );
}

export function exampleTarget(card: StudyCard, text: string) {
  const forms = [
    card.originalForm,
    card.lemma,
    card.verbForms?.past,
    card.verbForms?.participle,
  ];
  const [base, ...particles] = card.lemma.split(" ");
  const endings = [
    `${base}s`,
    `${base}es`,
    `${base}ed`,
    `${base}ing`,
    `${base.replace(/e$/u, "")}ing`,
    `${base.replace(/e$/u, "")}ed`,
    `${base.replace(/y$/u, "i")}ed`,
  ];
  if (card.partOfSpeech === "verb" || card.partOfSpeech === "phrase") {
    forms.push(...endings.map((first) => [first, ...particles].join(" ")));
  }
  return forms.find((form) => form && targetOffset(text, form) >= 0) ?? "";
}

export function StudySource({
  card,
  deckId,
  rate,
  onManual,
  translationOpen,
  preload,
}: {
  card: StudyCard;
  deckId: string;
  rate: number;
  onManual: () => void;
  translationOpen?: boolean;
  preload?: boolean;
}) {
  const { evidence } = card;
  const context = evidence.context;
  return (
    <section className="flashcard-section">
      <div className="flashcard-section-head">
        <h3>Oración original</h3>
        <AudioControl
          deckId={deckId}
          card={card}
          role="source"
          text={evidence.text}
          label="la oración original"
          playbackRate={rate}
          study="icon"
          preload={preload}
          onManual={onManual}
        />
      </div>
      <p className="flashcard-sentence" lang="en">
        {context && evidence.start > context.start && "… "}
        <HighlightedSentence
          text={evidence.text}
          target={card.originalForm}
          offset={evidence.targetOffset}
        />
        {context &&
          evidence.start + (evidence.originalQuote ?? evidence.text).length <
            context.start + context.text.length &&
          " …"}
      </p>
      {translationOpen !== undefined && evidence.translation && (
        <Translation text={evidence.translation} open={translationOpen} />
      )}
      {translationOpen !== undefined && context && (
        <details className="flashcard-translation">
          <summary>Ver contexto completo</summary>
          <p lang="en">{context.text}</p>
        </details>
      )}
    </section>
  );
}
