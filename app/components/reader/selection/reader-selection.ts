/** Range of text inside one or more paragraphs of the active chapter. */
export type PassageRange = {
  paragraph: number;
  start: number;
  endParagraph: number;
  end: number;
};

export type SelectionChip = {
  range: PassageRange;
  text: string;
  rect: DOMRect;
  words: number;
};

/** Whether the character slice `[start, end)` in `paragraph` falls inside `passage`. */
export function spanInPassage(
  passage: PassageRange | undefined,
  paragraph: number,
  start: number,
  end: number,
): boolean {
  if (!passage || start >= end) return false;
  if (paragraph < passage.paragraph || paragraph > passage.endParagraph) {
    return false;
  }
  if (paragraph === passage.paragraph && end <= passage.start) return false;
  if (paragraph === passage.endParagraph && start >= passage.end) return false;
  return true;
}

/** Reads the active DOM selection inside the chapter as paragraph offsets. */
export function readSelectionIn(
  container: HTMLElement | null,
  countWords: (text: string) => number,
): SelectionChip | undefined {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) return;
  const range = selection.getRangeAt(0);
  const paragraphOf = (node: Node) =>
    (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>(
      "[data-paragraph]",
    );
  const startEl = paragraphOf(range.startContainer);
  const endEl = paragraphOf(range.endContainer);
  // Spanish paragraphs replace the original text: their offsets differ.
  if (
    !startEl ||
    !endEl ||
    startEl.lang === "es" ||
    endEl.lang === "es" ||
    !container?.contains(startEl) ||
    !container.contains(endEl)
  )
    return;
  const offsetIn = (element: HTMLElement, node: Node, offset: number) => {
    const before = new Range();
    before.selectNodeContents(element);
    before.setEnd(node, offset);
    return before.toString().length;
  };
  const passage: PassageRange = {
    paragraph: Number(startEl.dataset.paragraph),
    start: offsetIn(startEl, range.startContainer, range.startOffset),
    endParagraph: Number(endEl.dataset.paragraph),
    end: offsetIn(endEl, range.endContainer, range.endOffset),
  };
  if (passage.end === 0 && passage.endParagraph > passage.paragraph) {
    const last = container.querySelector<HTMLElement>(
      `[data-paragraph="${passage.endParagraph - 1}"]`,
    );
    if (!last) return;
    passage.endParagraph--;
    passage.end = last.textContent.length;
  }
  if (
    passage.start === startEl.textContent.length &&
    passage.paragraph < passage.endParagraph
  ) {
    passage.paragraph++;
    passage.start = 0;
  }
  const text = selection.toString().trim();
  if (!text || passage.endParagraph < passage.paragraph) return;
  return {
    range: passage,
    text,
    rect: range.getBoundingClientRect(),
    words: countWords(text),
  };
}
