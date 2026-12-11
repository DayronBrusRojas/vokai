type SourceSentence = { text: string; start: number };

export function targetOffset(
  text: string,
  form: string,
  exact = false,
): number {
  if (!form) return -1;
  const escaped = form.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return (
    new RegExp(
      `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,
      exact ? "u" : "iu",
    ).exec(text)?.index ?? -1
  );
}

export function citeStudyExcerpt(
  sentence: SourceSentence,
  form: string,
  original = sentence,
  sourceOffset?: number,
) {
  const match = sourceOffset ?? targetOffset(sentence.text, form, true);
  if (match < 0)
    return { ...sentence, targetOffset: sentence.text.indexOf(form) };
  const tokens = [...sentence.text.matchAll(/\S+/gu)];
  let start = 0;
  let end = sentence.text.length;
  if (tokens.length > 25) {
    const left = [...sentence.text.slice(0, match).matchAll(/[,;:—]/gu)].at(-1);
    const right = /[,;:—]/u.exec(sentence.text.slice(match + form.length));
    const clauseStart = left ? left.index + 1 : 0;
    const clauseEnd = right ? match + form.length + right.index : end;
    const clause = sentence.text.slice(clauseStart, clauseEnd).trim();
    const count = clause.split(/\s+/u).length;
    if (count >= 8 && count <= 25) {
      start =
        clauseStart +
        sentence.text.slice(clauseStart, clauseEnd).indexOf(clause);
      end = start + clause.length;
    } else {
      const focus = tokens.findIndex(
        (token) => token.index + token[0].length > match,
      );
      const first = Math.max(0, Math.min(focus - 7, tokens.length - 20));
      const last = tokens[Math.min(tokens.length - 1, first + 19)];
      start = tokens[first].index;
      end = Math.max(last.index + last[0].length, match + form.length);
    }
  }
  const excerpt = {
    text: sentence.text.slice(start, end),
    start: sentence.start + start,
    targetOffset: match - start,
  };
  return {
    ...excerpt,
    ...(excerpt.start !== original.start || excerpt.text !== original.text
      ? { context: original }
      : {}),
  };
}
