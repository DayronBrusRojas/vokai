type SourceSentence = { text: string; start: number };

export interface TextSpan {
  /** UTF-16 start offset (inclusive) in the original unmodified string. */
  start: number;
  /** UTF-16 end offset (exclusive) in the original unmodified string. */
  end: number;
}

/** True when `offset` cuts through the middle of a UTF-16 surrogate pair. */
export function isSurrogateBoundarySplit(text: string, offset: number) {
  if (offset <= 0 || offset >= text.length) return false;
  const prev = text.charCodeAt(offset - 1);
  const curr = text.charCodeAt(offset);
  return prev >= 0xd800 && prev <= 0xdbff && curr >= 0xdc00 && curr <= 0xdfff;
}

function normalizeEquivalent(value: string) {
  return value.normalize("NFC").replaceAll("\u2019", "'");
}

function buildNormalizedIndex(text: string) {
  let normalized = "";
  const origStarts: number[] = [];
  const origEnds: number[] = [];

  for (const match of text.matchAll(/\P{M}\p{M}*|\p{M}+/gu)) {
    const origStart = match.index;
    const origEnd = origStart + match[0].length;
    const chunk = normalizeEquivalent(match[0]);
    for (let i = 0; i < chunk.length; i++) {
      normalized += chunk[i];
      origStarts.push(origStart);
      origEnds.push(origEnd);
    }
  }

  return { normalized, origStarts, origEnds };
}

/**
 * Finds all word-boundary occurrences of `form` inside `text`, returning exact
 * UTF-16 `{ start, end }` spans into the original unmodified string. Handles
 * surrogate pairs (emojis), combining Unicode marks (NFD/NFC equivalence), and
 * typographic apostrophes (`’` vs `'`).
 */
export function findTargetOffsets(
  text: string,
  form: string,
  exact = false,
): TextSpan[] {
  if (!form) return [];
  const needle = normalizeEquivalent(form);
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`,
    exact ? "gu" : "giu",
  );

  const { normalized, origStarts, origEnds } = buildNormalizedIndex(text);
  const matches: TextSpan[] = [];
  for (const match of normalized.matchAll(pattern)) {
    const normStart = match.index;
    const normEnd = normStart + match[0].length;
    if (normEnd === normStart) continue;
    const start = origStarts[normStart];
    const end = origEnds[normEnd - 1];
    if (
      start !== undefined &&
      end !== undefined &&
      !isSurrogateBoundarySplit(text, start) &&
      !isSurrogateBoundarySplit(text, end)
    ) {
      matches.push({ start, end });
    }
  }
  return matches;
}

/** Only disambiguate repeated forms. Keep the quoted sentence unchanged. */
export function occurrenceHint(
  sentence: string,
  form: string,
  offset: number | undefined,
) {
  if (offset === undefined) return {};
  const matches = findTargetOffsets(sentence, form);
  const index = matches.findIndex((match) => match.start === offset);
  if (index < 0 || matches.length < 2) return {};
  return {
    targetOffset: offset,
    targetOccurrence: { number: index + 1, of: matches.length },
  };
}

export function targetOffset(
  text: string,
  form: string,
  exact = false,
): number {
  return findTargetOffsets(text, form, exact)[0]?.start ?? -1;
}

export type OccurrenceResolution =
  | {
      status: "resolved";
      startOffset: number;
      endOffset: number;
      documentStart: number;
      documentEnd: number;
      form: string;
      method: "explicit_offsets" | "occurrence_index" | "unique_match";
    }
  | {
      status: "ambiguous";
      matchCount: number;
      matches: TextSpan[];
    }
  | {
      status: "invalid_offset";
      reason: string;
      matches: TextSpan[];
    }
  | {
      status: "not_found";
    };

/**
 * Deterministically resolves a candidate occurrence inside a sentence using
 * sentence-local UTF-16 coordinates. Ambiguous or invalid positions are
 * reported explicitly instead of silently falling back to the first match.
 */
export function resolveCandidateOccurrence(
  sentence: { id: string; start: number; text: string },
  candidate: {
    form: string;
    startOffset?: number;
    endOffset?: number;
    occurrenceIndex?: number;
  },
): OccurrenceResolution {
  const { text } = sentence;
  const hasStart = candidate.startOffset !== undefined;
  const hasEnd = candidate.endOffset !== undefined;
  const matches = findTargetOffsets(text, candidate.form, true);

  if (hasStart !== hasEnd) {
    return {
      status: "invalid_offset",
      reason: "incomplete_offset_pair",
      matches,
    };
  }

  if (hasStart && hasEnd) {
    const start = candidate.startOffset!;
    const end = candidate.endOffset!;
    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      start < 0 ||
      end <= start ||
      end > text.length
    ) {
      return { status: "invalid_offset", reason: "out_of_bounds", matches };
    }
    if (
      isSurrogateBoundarySplit(text, start) ||
      isSurrogateBoundarySplit(text, end)
    ) {
      return {
        status: "invalid_offset",
        reason: "splits_surrogate_pair",
        matches,
      };
    }
    const slice = text.slice(start, end);
    if (normalizeEquivalent(slice) !== normalizeEquivalent(candidate.form)) {
      return { status: "invalid_offset", reason: "slice_mismatch", matches };
    }
    if (!matches.some((m) => m.start === start && m.end === end)) {
      return {
        status: "invalid_offset",
        reason: "not_word_boundary",
        matches,
      };
    }
    if (candidate.occurrenceIndex !== undefined) {
      const indexed = matches[candidate.occurrenceIndex];
      if (!indexed || indexed.start !== start || indexed.end !== end) {
        return {
          status: "invalid_offset",
          reason: "occurrence_index_mismatch",
          matches,
        };
      }
    }
    return {
      status: "resolved",
      startOffset: start,
      endOffset: end,
      documentStart: sentence.start + start,
      documentEnd: sentence.start + end,
      form: slice,
      method: "explicit_offsets",
    };
  }

  if (candidate.occurrenceIndex !== undefined) {
    if (
      !Number.isInteger(candidate.occurrenceIndex) ||
      candidate.occurrenceIndex < 0 ||
      candidate.occurrenceIndex >= matches.length
    ) {
      return {
        status: "invalid_offset",
        reason: "occurrence_index_out_of_range",
        matches,
      };
    }
    const chosen = matches[candidate.occurrenceIndex];
    return {
      status: "resolved",
      startOffset: chosen.start,
      endOffset: chosen.end,
      documentStart: sentence.start + chosen.start,
      documentEnd: sentence.start + chosen.end,
      form: text.slice(chosen.start, chosen.end),
      method: "occurrence_index",
    };
  }

  if (matches.length === 0) return { status: "not_found" };
  if (matches.length > 1) {
    return { status: "ambiguous", matchCount: matches.length, matches };
  }
  const [only] = matches;
  return {
    status: "resolved",
    startOffset: only.start,
    endOffset: only.end,
    documentStart: sentence.start + only.start,
    documentEnd: sentence.start + only.end,
    form: text.slice(only.start, only.end),
    method: "unique_match",
  };
}

export function citeStudyExcerpt(
  sentence: SourceSentence,
  form: string,
  original = sentence,
  sourceOffset?: number,
) {
  let match: number;
  let matchEnd: number;
  if (sourceOffset !== undefined) {
    const candidateSlice = sentence.text.slice(
      sourceOffset,
      sourceOffset + form.length,
    );
    if (
      sourceOffset < 0 ||
      sourceOffset > sentence.text.length ||
      isSurrogateBoundarySplit(sentence.text, sourceOffset) ||
      isSurrogateBoundarySplit(sentence.text, sourceOffset + form.length) ||
      normalizeEquivalent(candidateSlice) !== normalizeEquivalent(form)
    ) {
      throw new Error("Invalid source offset for cited excerpt.");
    }
    match = sourceOffset;
    matchEnd = sourceOffset + form.length;
  } else {
    const found = findTargetOffsets(sentence.text, form, true)[0];
    if (!found) {
      return { ...sentence, targetOffset: sentence.text.indexOf(form) };
    }
    match = found.start;
    matchEnd = found.end;
  }

  const tokens = [...sentence.text.matchAll(/\S+/gu)];
  let start = 0;
  let end = sentence.text.length;
  if (tokens.length > 25) {
    const left = [...sentence.text.slice(0, match).matchAll(/[,;:—]/gu)].at(-1);
    const right = /[,;:—]/u.exec(sentence.text.slice(matchEnd));
    const clauseStart = left ? left.index + 1 : 0;
    const clauseEnd = right ? matchEnd + right.index : end;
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
      end = Math.max(last.index + last[0].length, matchEnd);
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
