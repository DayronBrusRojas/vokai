import type { VisualDirection } from "./contracts.ts";

export function buildEducationalIllustrationPrompt(
  direction: VisualDirection,
): string {
  const coreScene =
    direction.generationPrompt?.trim() ||
    direction.visualDescription?.trim() ||
    direction.concept;
  const required = direction.requiredVisualElements?.length
    ? `Key visual elements: ${direction.requiredVisualElements.slice(0, 5).join(", ")}.`
    : "";
  const forbidden =
    direction.forbiddenAssociations?.length || direction.avoidTerms?.length
      ? `Avoid unrelated objects or senses: ${[
          ...(direction.forbiddenAssociations ?? []),
          ...(direction.avoidTerms ?? []),
        ]
          .slice(0, 6)
          .join(", ")}.`
      : "";

  return [
    "Clear minimalist editorial educational illustration for a vocabulary flashcard.",
    `Single clear central scene depicting the meaning: ${coreScene}.`,
    required,
    "Simple warm off-white background, clean composition, minimal distractions, high readability at small card size.",
    "Strictly NO text, NO words, NO letters, NO captions, NO watermarks.",
    forbidden,
  ]
    .filter(Boolean)
    .join(" ");
}
