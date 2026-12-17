"use client";

import { ArrowRight } from "lucide-react";
import { useState } from "react";
import type { StudyCard } from "../../../../src/domain/decks";
import { AudioControl } from "../audio-player";
import { CardDetails } from "./card-details";
import {
  exampleTarget,
  HighlightedSentence,
  StudySource,
  Translation,
} from "./card-parts";
import type { StudyPrefs } from "./study-prefs";

/** Front shows the word; the back adds meaning, media and sentences. */
export function Flashcard({
  card,
  deckId,
  prefs,
  reveal,
  audio,
  otherMeanings,
  sourceUrl,
  onReveal,
  onReadSource,
}: {
  card: StudyCard;
  deckId: string;
  prefs: StudyPrefs;
  reveal: boolean;
  audio: { stop: () => void; retry: () => void; blocked: boolean };
  otherMeanings: string[];
  sourceUrl: string | null | undefined;
  onReveal: () => void;
  onReadSource: (id: string, reference?: StudyCard["readingReference"]) => void;
}) {
  const [failedImage, setFailedImage] = useState("");
  const imageKey = card.image?.assetKey;
  const ipa =
    card.phonetics?.ipa ??
    (card.classification.ipa.origin !== "unknown"
      ? card.classification.ipa.value
      : undefined);
  return (
    <section
      className={`flashcard ${reveal ? "flashcard-back" : "flashcard-front"}`}
      key={card.id}
      aria-label={reveal ? "Respuesta" : "Tarjeta de estudio"}
    >
      {!reveal && (
        <button
          className="flashcard-surface"
          type="button"
          aria-label={`Revelar el significado de ${card.originalForm}`}
          onClick={onReveal}
        />
      )}
      <header className="flashcard-word">
        <h1 lang="en">{card.originalForm}</h1>
        {prefs.showIpa && ipa && <p className="flashcard-ipa">{ipa}</p>}
        <AudioControl
          deckId={deckId}
          card={card}
          role="word"
          text={card.originalForm}
          label="la palabra"
          playbackRate={prefs.playbackRate}
          study={reveal ? "icon" : "label"}
          preload={
            prefs.autoAudio && (reveal ? prefs.autoWord : prefs.autoFront)
          }
          onManual={audio.stop}
        />
      </header>
      {audio.blocked && (
        <div className="flashcard-audio-notice">
          <p role="status">
            El navegador necesita un clic para reproducir el audio.
          </p>
          <button className="secondary" type="button" onClick={audio.retry}>
            Activar audio
          </button>
        </div>
      )}

      {reveal && (
        <div className="flashcard-meaning">
          <h2>{card.translation}</h2>
          {prefs.showEnglishDefinition && <p lang="en">{card.gloss}</p>}
        </div>
      )}

      {prefs.imagePosition !== "hidden" &&
        (reveal || (prefs.contextHint && prefs.imagePosition === "front")) &&
        imageKey &&
        imageKey !== failedImage &&
        card.image && (
          <figure className="flashcard-image">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/decks/${deckId}/media/${imageKey}`}
              alt={card.visual?.concept || card.image.title}
              onError={() => setFailedImage(imageKey)}
            />
          </figure>
        )}
      {!reveal && prefs.contextHint && prefs.showSentence && (
        <div className="flashcard-context front-context">
          <StudySource
            card={card}
            deckId={deckId}
            rate={prefs.playbackRate}
            onManual={audio.stop}
          />
        </div>
      )}

      {reveal && (
        <div className="flashcard-context">
          {prefs.showIrregular && card.verbForms && (
            <section className="flashcard-section">
              <h3>Formas irregulares</h3>
              <p lang="en">
                {card.lemma}{" "}
                <ArrowRight className="inline-icon" size="1em" aria-hidden />{" "}
                {card.verbForms.past}{" "}
                <ArrowRight className="inline-icon" size="1em" aria-hidden />{" "}
                {card.verbForms.participle}
              </p>
            </section>
          )}
          {prefs.showSentence && (
            <StudySource
              card={card}
              deckId={deckId}
              rate={prefs.playbackRate}
              onManual={audio.stop}
              translationOpen={prefs.showTranslation}
              preload={prefs.autoAudio && prefs.autoSource}
            />
          )}
          {prefs.showExample && card.examples[0] && (
            <section className="flashcard-section">
              <div className="flashcard-section-head">
                <h3>Ejemplo de uso</h3>
                <AudioControl
                  deckId={deckId}
                  card={card}
                  role="example"
                  text={card.examples[0].text}
                  label="el ejemplo"
                  playbackRate={prefs.playbackRate}
                  study="icon"
                  preload={prefs.autoAudio && prefs.autoExample}
                  onManual={audio.stop}
                />
              </div>
              <p className="flashcard-sentence" lang="en">
                <HighlightedSentence
                  text={card.examples[0].text}
                  target={exampleTarget(card, card.examples[0].text)}
                />
              </p>
              {card.examples[0].translation && (
                <Translation
                  text={card.examples[0].translation}
                  open={prefs.showTranslation}
                />
              )}
            </section>
          )}
          <CardDetails
            card={card}
            prefs={prefs}
            otherMeanings={otherMeanings}
            sourceUrl={sourceUrl}
            onReadSource={onReadSource}
          />
        </div>
      )}
    </section>
  );
}
