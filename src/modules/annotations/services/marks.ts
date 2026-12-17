import type { Annotation } from "../policy.ts";

export type Anchor = Pick<
  Annotation,
  "startParagraph" | "startOffset" | "endParagraph" | "endOffset"
>;
export type Lines = NonNullable<Annotation["drawing"]>;

export function excerpt(paragraphs: readonly string[], anchor: Anchor) {
  const {
    startParagraph: a,
    endParagraph: b,
    startOffset: i,
    endOffset: j,
  } = anchor;
  if (a === b) return paragraphs[a]?.slice(i, j) ?? "";
  return [
    paragraphs[a]?.slice(i),
    ...paragraphs.slice(a + 1, b),
    paragraphs[b]?.slice(0, j),
  ].join(" ");
}

export function sameAnchor(a: Anchor, b: Anchor) {
  return (
    a.startParagraph === b.startParagraph &&
    a.endParagraph === b.endParagraph &&
    a.startOffset === b.startOffset &&
    a.endOffset === b.endOffset
  );
}

export type Mark = { start: number; end: number; item: Annotation };
export function indexMarks(paragraphs: readonly string[], items: Annotation[]) {
  const groups = new Map<number, Mark[]>();
  for (const item of items) {
    for (
      let p = item.startParagraph;
      p <= item.endParagraph && p < paragraphs.length;
      p++
    ) {
      const start = p === item.startParagraph ? item.startOffset : 0;
      const end =
        p === item.endParagraph ? item.endOffset : paragraphs[p].length;
      if (start >= end) continue;
      const group = groups.get(p) ?? [];
      group.push({ start, end, item });
      groups.set(p, group);
    }
  }
  return groups;
}

// Split only at mark boundaries. A word remains a single dictionary target.
export function segments(start: number, end: number, marks: Mark[]) {
  const cuts = new Set([start, end]);
  const active = marks.filter((m) => m.start < end && m.end > start);
  for (const m of active) {
    cuts.add(Math.max(m.start, start));
    cuts.add(Math.min(m.end, end));
  }
  const points = [...cuts].sort((a, b) => a - b);
  return points.slice(1).map((to, i) => ({
    from: points[i],
    to,
    items: active
      .filter((m) => m.start < to && m.end > points[i])
      .map((m) => m.item),
  }));
}
