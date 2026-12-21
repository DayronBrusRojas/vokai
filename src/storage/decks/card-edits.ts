import { cardSchema } from "../../domain/contracts.ts";
import {
  studyCardSchema,
  type EditCard,
  type StudyCard,
} from "../../domain/decks.ts";
import { computeAudioStatus, inDeck } from "./types.ts";

function resolveEditedPhonetics(current: StudyCard, edit: EditCard) {
  if (!edit.phonetics) {
    return {
      phonetics: current.phonetics,
      ipaLabel: current.classification.ipa,
    };
  }
  const switchedVariant =
    typeof edit.phonetics.selectedVariantIndex === "number" &&
    current.phonetics?.variants?.[edit.phonetics.selectedVariantIndex];
  const phonetics = {
    ipa: switchedVariant ? switchedVariant.ipa : edit.phonetics.ipa,
    kokoroIpa: switchedVariant
      ? switchedVariant.kokoroIpa
      : current.phonetics?.kokoroIpa,
    spanishApprox: switchedVariant
      ? switchedVariant.spanishApprox
      : (edit.phonetics.spanishApprox ?? current.phonetics?.spanishApprox),
    syllables: switchedVariant
      ? switchedVariant.syllables
      : (edit.phonetics.syllables ?? current.phonetics?.syllables),
    stressedSyllable: switchedVariant
      ? switchedVariant.stressedSyllable
      : current.phonetics?.stressedSyllable,
    accent: edit.phonetics.accent ?? current.phonetics?.accent ?? "en-US",
    origin: switchedVariant
      ? switchedVariant.origin
      : edit.phonetics.ipa !== current.phonetics?.ipa
        ? ("estimate" as const)
        : (current.phonetics?.origin ?? ("estimate" as const)),
    verification: switchedVariant
      ? switchedVariant.origin === "source"
        ? ("verified" as const)
        : ("estimated" as const)
      : edit.phonetics.ipa !== current.phonetics?.ipa
        ? ("estimated" as const)
        : (edit.phonetics.verification ??
          current.phonetics?.verification ??
          ("estimated" as const)),
    provenance: switchedVariant
      ? current.phonetics?.provenance
      : edit.phonetics.ipa !== current.phonetics?.ipa
        ? {
            source: "Edición manual",
            version: "user-v1",
          }
        : current.phonetics?.provenance,
    variants: current.phonetics?.variants,
    selectedVariantIndex:
      edit.phonetics.selectedVariantIndex ??
      current.phonetics?.selectedVariantIndex,
    matchedByContext: current.phonetics?.matchedByContext,
  };
  const ipaLabel = {
    origin: "estimate" as const,
    value: phonetics.ipa,
    method: switchedVariant ? "cmudict-variant" : "user-edit",
  };
  return { phonetics, ipaLabel };
}

export async function updateCard(
  owner: string,
  deck: string,
  id: string,
  edit: EditCard,
) {
  return inDeck(owner, deck, async (client, cards) => {
    const index = cards.findIndex((card) => card.id === id);
    const current = cards[index];
    if (!current) return;
    if (current.revision !== edit.revision) return "conflict";

    const nextExamples = edit.examples?.length
      ? edit.examples
      : edit.example && edit.exampleTranslation
        ? [
            { text: edit.example, translation: edit.exampleTranslation },
            ...current.examples.slice(1),
          ]
        : current.examples;

    const nextWord = edit.originalForm ?? current.originalForm;
    const nextSourceText = edit.sourceText ?? current.evidence.text;
    const originalQuote =
      current.evidence.originalQuote ?? current.evidence.text;

    const { phonetics: nextPhonetics, ipaLabel: nextIpaLabel } =
      resolveEditedPhonetics(current, edit);

    const accentChanged =
      edit.phonetics?.accent &&
      edit.phonetics.accent !== current.phonetics?.accent;
    const variantChanged =
      typeof edit.phonetics?.selectedVariantIndex === "number" &&
      edit.phonetics.selectedVariantIndex !==
        current.phonetics?.selectedVariantIndex;

    const audio = current.audio?.filter((item) => {
      if (accentChanged || variantChanged) return false;
      if (item.role === "word" && nextWord !== current.originalForm)
        return false;
      if (item.role === "source" && nextSourceText !== current.evidence.text)
        return false;
      if (item.role === "example") {
        const idx = item.exampleIndex ?? 0;
        const oldEx = current.examples[idx]?.text;
        const newEx = nextExamples[idx]?.text;
        if (!newEx || oldEx !== newEx) return false;
      }
      return true;
    });

    const payload = cardSchema.parse({
      ...current,
      lemma: edit.lemma ?? current.lemma,
      originalForm: nextWord,
      partOfSpeech: edit.partOfSpeech ?? current.partOfSpeech,
      gloss: edit.gloss ?? current.gloss,
      translation: edit.translation,
      evidence: {
        ...current.evidence,
        text: nextSourceText,
        originalQuote,
        targetOffset:
          nextSourceText === current.evidence.text &&
          nextWord === current.originalForm
            ? current.evidence.targetOffset
            : undefined,
        translation: edit.sourceTranslation,
      },
      examples: nextExamples,
      classification: {
        ...current.classification,
        ipa: nextIpaLabel,
      },
      phonetics: nextPhonetics,
      revision: current.revision + 1,
      audio,
    });

    cards[index] = studyCardSchema.parse({
      ...current,
      ...payload,
      difficulty: edit.difficulty ?? current.difficulty,
      tags: edit.tags ?? current.tags,
      audioStatus: computeAudioStatus(audio),
    });
    await client.query(
      "UPDATE vokai_deck SET cards=$3 WHERE owner_id=$1 AND id=$2",
      [owner, deck, JSON.stringify(cards)],
    );
    return cards[index];
  });
}

export async function replaceCardInDeck(
  owner: string,
  deck: string,
  id: string,
  expectedRevision: number,
  buildNext: (current: StudyCard) => StudyCard,
) {
  return inDeck(owner, deck, async (client, cards) => {
    const index = cards.findIndex((card) => card.id === id);
    const current = cards[index];
    if (!current) return undefined;
    if (current.revision !== expectedRevision) return "conflict" as const;
    const next = studyCardSchema.parse({
      ...buildNext(current),
      revision: current.revision + 1,
    });
    cards[index] = next;
    await client.query(
      "UPDATE vokai_deck SET cards=$3 WHERE owner_id=$1 AND id=$2",
      [owner, deck, JSON.stringify(cards)],
    );
    return next;
  });
}
