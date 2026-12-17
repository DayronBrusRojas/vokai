"use client";

import { useState } from "react";
import {
  accessStates,
  candidateKey,
  isUsable,
  type AnalyzedDocument,
} from "../../../src/domain/document";
import {
  normalizePassage,
  vocabularySentences,
} from "../../../src/domain/stages";
import { SelectMenu } from "../ui/select-menu";
import { ArrowUpRight } from "lucide-react";

const levels = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
const LEVEL_OPTIONS = [
  { value: "", label: "Todos los niveles" },
  ...levels.map((item) => ({
    value: item,
    label: item,
  })),
];
const categories = {
  noun: "Sustantivos",
  verb: "Verbos",
  adjective: "Adjetivos",
  adverb: "Adverbios",
  phrasal: "Phrasal verbs",
  idiom: "Expresiones idiomáticas",
  abstract: "Conceptos abstractos",
  other: "Otros",
} as const;

export function DocumentPreview({
  result,
  included,
  knownLemmas,
  onToggle,
  onSelect,
}: {
  result: AnalyzedDocument;
  included: string[];
  onToggle: (key: string) => void;
  knownLemmas?: string[];
  onSelect: (keys: string[]) => void;
}) {
  const [level, setLevel] = useState("");
  const sentences = result.text
    ? vocabularySentences(normalizePassage(result.text))
    : [];
  const lemmas = new Set(result.candidates.map((candidate) => candidate.lemma));
  const expressions = result.candidates.filter(
    (candidate) =>
      candidate.category === "phrasal" ||
      candidate.category === "idiom" ||
      (!candidate.category && candidate.lemma.includes(" ")),
  );
  const newCandidates = result.candidates.filter(
    (item) => !knownLemmas?.includes(item.lemma),
  );
  const harder = result.candidates
    .filter((item) => item.cefr)
    .sort((left, right) => right.cefr!.localeCompare(left.cefr!));
  const difficulty = levels.map(
    (item) =>
      result.candidates.filter((candidate) => candidate.cefr === item).length,
  );
  const estimated = difficulty.reduce((sum, count) => sum + count, 0);
  const median = difficulty.findIndex(
    (_, index) =>
      difficulty.slice(0, index + 1).reduce((sum, count) => sum + count, 0) >=
      Math.ceil(estimated / 2),
  );

  return (
    <section className="document-preview" aria-label="Resultado del análisis">
      <p
        className={isUsable(result.state) ? "document-state" : "alert"}
        role="status"
      >
        {accessStates[result.state]}
      </p>
      {result.title && <h2>{result.title}</h2>}
      {result.sourceUrl && (
        <p className="document-source">
          <a href={result.sourceUrl} target="_blank" rel="noreferrer">
            Abrir página original{" "}
            <ArrowUpRight className="inline-icon" size="1em" aria-hidden />
          </a>
          <small>{result.sourceUrl}</small>
        </p>
      )}
      {result.author && <p>Autoría · {result.author}</p>}
      {result.translator && <p>Traducción · {result.translator}</p>}
      {result.language && (
        <p>
          Idioma ·{" "}
          {result.language === "en"
            ? "Inglés"
            : result.language === "es"
              ? "Español"
              : result.language === "unknown"
                ? "Sin identificar"
                : result.language}
        </p>
      )}
      {result.attributions?.length ? (
        <details>
          <summary>Créditos de la página</summary>
          <ul>
            {result.attributions.map((credit) => (
              <li key={credit}>{credit}</li>
            ))}
          </ul>
        </details>
      ) : null}
      {result.warnings.length > 0 && (
        <ul className="document-warnings">
          {result.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}
      {result.state === "SUCCESS" && (
        <p className="muted">
          La página devolvió texto utilizable. La integridad del capítulo
          original no está verificada.
        </p>
      )}
      {result.text && (
        <>
          <dl className="learning-metrics">
            {result.recoveredWords !== undefined && (
              <div>
                <dt>Palabras recuperadas antes de clasificar</dt>
                <dd>{result.recoveredWords.toLocaleString("es")}</dd>
              </div>
            )}
            <div>
              <dt>Palabras del fragmento</dt>
              <dd>{result.stats.words.toLocaleString("es")}</dd>
            </div>
            <div>
              <dt>Palabras diferentes del fragmento</dt>
              <dd>{result.stats.uniqueWords.toLocaleString("es")}</dd>
            </div>
            <div>
              <dt>Lectura estimada</dt>
              <dd>{Math.max(1, Math.ceil(result.stats.words / 180))} min</dd>
            </div>
            <div>
              <dt>Oraciones del fragmento</dt>
              <dd>{result.stats.sentences}</dd>
            </div>
            {result.paragraphs !== undefined && (
              <div>
                <dt>Párrafos de estudio</dt>
                <dd>{result.paragraphs}</dd>
              </div>
            )}
            {result.recoverableParagraphs !== undefined && (
              <div>
                <dt>Cobertura de los párrafos recuperados</dt>
                <dd>
                  {result.reviewedParagraphs ?? 0} /{" "}
                  {result.recoverableParagraphs}
                </dd>
              </div>
            )}
            {result.excludedBlocks !== undefined && (
              <div>
                <dt>Bloques del texto recuperado excluidos</dt>
                <dd>{result.excludedBlocks}</dd>
              </div>
            )}
            <div>
              <dt>Lemas diferentes entre candidatos</dt>
              <dd>{lemmas.size}</dd>
            </div>
            <div>
              <dt>Sentidos y expresiones candidatos</dt>
              <dd>{result.candidates.length}</dd>
            </div>
            {knownLemmas && (
              <div>
                <dt>Candidatos con lemas nuevos en tu biblioteca</dt>
                <dd>{newCandidates.length}</dd>
              </div>
            )}
            {estimated > 0 && (
              <div>
                <dt>Nivel central estimado del vocabulario</dt>
                <dd>{levels[median]}</dd>
              </div>
            )}
          </dl>
          <details>
            <summary>Ver el texto que usará Vokai</summary>
            <div className="document-excerpt" lang="en">
              {result.text}
            </div>
          </details>
        </>
      )}
      {result.candidates.length > 0 && (
        <>
          <div
            className="learning-actions"
            role="group"
            aria-label="Selección de vocabulario"
          >
            <button
              type="button"
              className="secondary compact"
              onClick={() => onSelect(result.candidates.map(candidateKey))}
            >
              Más relevante
            </button>
            {knownLemmas && (
              <button
                type="button"
                className="secondary compact"
                disabled={!newCandidates.length}
                onClick={() => onSelect(newCandidates.map(candidateKey))}
              >
                Solo lemas nuevos
              </button>
            )}
            <button
              type="button"
              className="secondary compact"
              disabled={!harder.length}
              onClick={() => onSelect(harder.map(candidateKey))}
            >
              Mayor dificultad
            </button>
            <button
              type="button"
              className="secondary compact"
              disabled={!expressions.length}
              onClick={() => onSelect(expressions.map(candidateKey))}
            >
              Verbos compuestos y expresiones
            </button>
          </div>
          <details>
            <summary>Revisar candidatos y excluir palabras conocidas</summary>
            {estimated > 0 && (
              <p className="muted">
                CEFR estimado ·{" "}
                {levels
                  .map((item, index) => `${item} ${difficulty[index]}`)
                  .join(" · ")}{" "}
                · Sin estimar {result.candidates.length - estimated}
              </p>
            )}
            <p className="muted">
              {Object.entries(categories)
                .map(
                  ([key, label]) =>
                    `${label} ${result.candidates.filter((item) => item.category === key).length}`,
                )
                .join(" · ")}
            </p>
            <SelectMenu
              label="Filtrar por CEFR estimado"
              value={level}
              options={LEVEL_OPTIONS}
              onChange={setLevel}
            />
            <ul className="document-candidates">
              {result.candidates
                .filter((item) => !level || item.cefr === level)
                .map((item) => {
                  const key = candidateKey(item);
                  return (
                    <li key={key}>
                      <label className="checkbox-label">
                        <input
                          type="checkbox"
                          checked={included.includes(key)}
                          onChange={() => onToggle(key)}
                        />{" "}
                        <strong lang="en">{item.lemma}</strong>
                        {item.cefr && <small>{item.cefr} estimado</small>}
                      </label>
                      <small lang="en">
                        {
                          sentences.find(
                            (sentence) => sentence.id === item.sentenceId,
                          )?.text
                        }
                      </small>
                      {item.senseHint && (
                        <small>
                          Sentido preliminar ·{" "}
                          <span lang="en">{item.senseHint}</span>
                        </small>
                      )}
                    </li>
                  );
                })}
            </ul>
          </details>
        </>
      )}
    </section>
  );
}
