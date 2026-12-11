"use client";

import {
  accessStates,
  candidateKey,
  isUsable,
  type AnalyzedDocument,
} from "../../src/domain/document";
import { normalizePassage } from "../../src/domain/stages";

export function DocumentPreview({
  result,
  included,
  onToggle,
  onAll,
}: {
  result: AnalyzedDocument;
  included: string[];
  onToggle: (key: string) => void;
  onAll: () => void;
}) {
  const sentences = result.text ? normalizePassage(result.text).sentences : [];
  const lemmas = new Set(result.candidates.map((candidate) => candidate.lemma));
  const expressions = result.candidates.filter((candidate) =>
    candidate.lemma.includes(" "),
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
            Abrir página original ↗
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
              <dt>Caracteres del fragmento</dt>
              <dd>{result.stats.characters.toLocaleString("es")}</dd>
            </div>
            <div>
              <dt>Oraciones del fragmento</dt>
              <dd>{result.stats.sentences}</dd>
            </div>
            <div>
              <dt>Lemas diferentes entre candidatos</dt>
              <dd>{lemmas.size}</dd>
            </div>
            <div>
              <dt>Candidatos para tu nivel</dt>
              <dd>{result.candidates.length}</dd>
            </div>
          </dl>
          <details>
            <summary>Ver el texto que usará Vokai</summary>
            <div className="document-excerpt" lang="en">
              {result.text}
            </div>
          </details>
        </>
      )}
      {expressions.length > 0 && (
        <p>
          Posibles expresiones o verbos compuestos ·{" "}
          <span lang="en">
            {expressions.map((item) => item.lemma).join(", ")}
          </span>
        </p>
      )}
      {result.candidates.length > 0 && (
        <>
          <p>
            Candidatos · <span lang="en">{[...lemmas].join(", ")}</span>
          </p>
          <details>
            <summary>Revisar candidatos y excluir palabras conocidas</summary>
            <button type="button" className="secondary compact" onClick={onAll}>
              Seleccionar todos
            </button>
            <ul className="document-candidates">
              {result.candidates.map((item) => {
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
