export type Annotation = {
  id: string;
  chapter: number;
  startParagraph: number;
  startOffset: number;
  endParagraph: number;
  endOffset: number;
  kind: "highlight" | "underline" | "strike" | "note";
  color: "gold" | "rose" | "sage" | "blue";
  note: string;
  drawing?: [number, number][][];
};
