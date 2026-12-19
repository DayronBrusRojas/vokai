import { usePreferences } from "../../../../src/modules/preferences";
import { useState } from "react";
import type { ImageAsset } from "../../../../src/domain/contracts";
import type { StudyCard, VoiceId } from "../../../../src/domain/decks";

type CandidateWithMeta = ImageAsset & { score?: number; reason?: string };

export function useCardEditorDraft(card: StudyCard) {
  // Text & meaning fields
  const [lemma, setLemma] = useState(card.lemma);
  const [originalForm, setOriginalForm] = useState(card.originalForm);
  const [partOfSpeech, setPartOfSpeech] = useState(card.partOfSpeech);
  const [gloss, setGloss] = useState(card.gloss);
  const [translation, setTranslation] = useState(card.translation);
  const [sourceText, setSourceText] = useState(card.evidence.text);
  const [sourceTranslation, setSourceTranslation] = useState(
    card.evidence.translation,
  );
  const [difficulty, setDifficulty] = useState<"low" | "medium" | "high">(
    card.difficulty,
  );
  const [tagsText, setTagsText] = useState(card.tags.join(", "));

  // Examples
  const [examples, setExamples] = useState(
    card.examples.map((ex) => ({ ...ex })),
  );

  const { effective, flush } = usePreferences();
  // Phonetics & Audio
  const [accent, setAccent] = useState<"en-US" | "en-GB">(
    card.phonetics?.accent ??
      (effective.voice.startsWith("b") ? "en-GB" : "en-US"),
  );
  const [ipa, setIpa] = useState(
    card.phonetics?.ipa ??
      (card.classification.ipa.origin !== "unknown"
        ? card.classification.ipa.value
        : ""),
  );
  const [spanishApprox, setSpanishApprox] = useState(
    card.phonetics?.spanishApprox ?? "",
  );
  const [syllablesText, setSyllablesText] = useState(
    card.phonetics?.syllables?.join(" · ") ?? "",
  );
  const [selectedVariant, setSelectedVariant] = useState<number | undefined>(
    card.phonetics?.selectedVariantIndex,
  );
  const [voice, setVoice] = useState<VoiceId | "">("");
  const [speed, setSpeed] = useState<number>(card.audio?.[0]?.speed ?? 1);

  // Image search
  const [imageQuery, setImageQuery] = useState(
    card.visual?.searchQuery || card.lemma,
  );
  const [candidates, setCandidates] = useState<CandidateWithMeta[]>(
    card.visualCandidates ?? [],
  );

  function syncFromCard(next: StudyCard) {
    setLemma(next.lemma);
    setOriginalForm(next.originalForm);
    setPartOfSpeech(next.partOfSpeech);
    setGloss(next.gloss);
    setTranslation(next.translation);
    setSourceText(next.evidence.text);
    setSourceTranslation(next.evidence.translation);
    setDifficulty(next.difficulty);
    setTagsText(next.tags.join(", "));
    setExamples(next.examples.map((e) => ({ ...e })));
    if (next.phonetics) {
      setAccent(next.phonetics.accent);
      setIpa(next.phonetics.ipa);
      setSpanishApprox(next.phonetics.spanishApprox ?? "");
      setSyllablesText(next.phonetics.syllables?.join(" · ") ?? "");
      setSelectedVariant(next.phonetics.selectedVariantIndex);
    }
    if (next.visualCandidates) {
      setCandidates(next.visualCandidates);
    }
  }

  function handleVariantChange(nextIndexRaw: string) {
    if (nextIndexRaw === "") {
      setSelectedVariant(undefined);
      return;
    }
    const idx = Number(nextIndexRaw);
    const variant = card.phonetics?.variants?.[idx];
    if (!variant) return;
    setSelectedVariant(idx);
    setIpa(variant.ipa);
    setSpanishApprox(variant.spanishApprox);
    setSyllablesText(variant.syllables.join(" · "));
    setAccent(variant.accent);
  }

  return {
    lemma,
    setLemma,
    originalForm,
    setOriginalForm,
    partOfSpeech,
    setPartOfSpeech,
    gloss,
    setGloss,
    translation,
    setTranslation,
    sourceText,
    setSourceText,
    sourceTranslation,
    setSourceTranslation,
    difficulty,
    setDifficulty,
    tagsText,
    setTagsText,
    examples,
    setExamples,
    accent,
    setAccent,
    ipa,
    setIpa,
    spanishApprox,
    setSpanishApprox,
    syllablesText,
    setSyllablesText,
    selectedVariant,
    setSelectedVariant,
    voice,
    flush,
    setVoice,
    speed,
    setSpeed,
    imageQuery,
    setImageQuery,
    candidates,
    setCandidates,
    syncFromCard,
    handleVariantChange,
  };
}

export type CardEditorDraft = ReturnType<typeof useCardEditorDraft>;
