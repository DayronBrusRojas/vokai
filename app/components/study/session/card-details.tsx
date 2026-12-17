"use client";

import type { StudyCard } from "../../../../src/domain/decks";
import { GRAMMAR_ES } from "../../../../src/domain/learning-labels";
import { DIFFICULTY_ES } from "./card-parts";
import type { StudyPrefs } from "./study-prefs";

/** Linguistic metadata, credits and source behind progressive disclosure. */
export function CardDetails({
  card,
  prefs,
  otherMeanings,
  sourceUrl,
  onReadSource,
}: {
  card: StudyCard;
  prefs: StudyPrefs;
  otherMeanings: string[];
  sourceUrl: string | null | undefined;
  onReadSource: (id: string, reference?: StudyCard["readingReference"]) => void;
}) {
  return (
    <details
      className="flashcard-details"
      open={prefs.showAdvanced || undefined}
    >
      <summary>Información adicional</summary>
      <dl>
        {!prefs.showEnglishDefinition && (
          <>
            <dt>Definición en inglés</dt>
            <dd lang="en">{card.gloss}</dd>
          </>
        )}
        <dt>Categoría gramatical</dt>
        <dd>
          {GRAMMAR_ES[card.partOfSpeech.toLowerCase()] ?? card.partOfSpeech}
        </dd>
        <dt>Dificultad estimada</dt>
        <dd>{DIFFICULTY_ES[card.difficulty]}</dd>
        {card.classification.cefr.origin !== "unknown" && (
          <>
            <dt>
              Nivel CEFR{" "}
              {card.classification.cefr.origin === "estimate" ? "estimado" : ""}
            </dt>
            <dd>{card.classification.cefr.value}</dd>
          </>
        )}
        {card.classification.register.origin !== "unknown" && (
          <>
            <dt>Registro</dt>
            <dd>{card.classification.register.value}</dd>
          </>
        )}
        {card.classification.frequency.origin !== "unknown" && (
          <>
            <dt>Frecuencia</dt>
            <dd>{card.classification.frequency.value}</dd>
          </>
        )}
        {otherMeanings.length > 0 && (
          <>
            <dt>Otros sentidos en este mazo</dt>
            <dd>{otherMeanings.join(" · ")}</dd>
          </>
        )}
        {card.phonetics && (
          <>
            <dt>Pronunciación</dt>
            <dd>
              {card.phonetics.accent === "en-GB"
                ? "Británica"
                : "Estadounidense"}{" "}
              ·{" "}
              {card.phonetics.provenance?.reference ? (
                <>
                  {" "}
                  <a
                    href={card.phonetics.provenance.reference}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {card.phonetics.provenance.source}
                  </a>
                </>
              ) : card.phonetics.verification === "estimated" ? (
                "Estimada"
              ) : (
                "Sin fuente verificada"
              )}
            </dd>
          </>
        )}
        {prefs.showSpanishApprox && card.phonetics?.spanishApprox && (
          <>
            <dt>Aproximación en español</dt>
            <dd>{card.phonetics.spanishApprox}</dd>
          </>
        )}
        {card.image && (
          <>
            <dt>Créditos de la imagen</dt>
            <dd>
              {card.image.creator} ·{" "}
              {card.image.licenseUrl ? (
                <a
                  href={card.image.licenseUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  {card.image.license}
                </a>
              ) : (
                card.image.license
              )}{" "}
              {card.image.sourceUrl && (
                <a href={card.image.sourceUrl} target="_blank" rel="noreferrer">
                  Ver fuente
                </a>
              )}
            </dd>
          </>
        )}
        {(sourceUrl || card.readingReference) && (
          <>
            <dt>Pasaje</dt>
            <dd>
              {card.readingReference ? (
                <button
                  className="secondary compact"
                  type="button"
                  onClick={() =>
                    onReadSource(
                      card.readingReference!.id,
                      card.readingReference,
                    )
                  }
                >
                  Ver aparición en la lectura
                </button>
              ) : (
                sourceUrl && (
                  <a href={sourceUrl} target="_blank" rel="noreferrer">
                    Ver fuente original
                  </a>
                )
              )}
            </dd>
          </>
        )}
      </dl>
    </details>
  );
}
