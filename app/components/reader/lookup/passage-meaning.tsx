"use client";

import type { SelectionMeaning } from "../../../../src/modules/selection-meaning/policy";

/**
 * Translation of a selection. A fragment shows its own meaning first and
 * then the sentence in Spanish with the matching words underlined.
 */
export function PassageMeaning({
  translation,
  meaning,
  onStudy,
}: {
  translation: string;
  meaning?: SelectionMeaning;
  onStudy?: () => void;
}) {
  const sentence = meaning?.sentenceTranslation;
  if (!meaning || !sentence) {
    return (
      <div className="lookup-passage">
        <p className="lookup-passage-translation">{translation}</p>
      </div>
    );
  }
  const [from, to] = meaning.highlight ?? [0, 0];
  return (
    <div className="lookup-passage" data-fragment="true">
      <p className="lookup-fragment-source" lang="en">
        {meaning.text}
      </p>
      <p className="lookup-passage-translation">{translation}</p>
      <p className="lookup-fragment-sentence">
        {to > from ? (
          <>
            {sentence.slice(0, from)}
            <mark>{sentence.slice(from, to)}</mark>
            {sentence.slice(to)}
          </>
        ) : (
          sentence
        )}
      </p>
      {onStudy && (
        <button type="button" className="secondary compact" onClick={onStudy}>
          Guardar para repasar
        </button>
      )}
    </div>
  );
}
