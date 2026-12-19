import type { FormEvent } from "react";
import type { StudyCard } from "../../../../src/domain/decks";
import { apiJson, type CardEditorRequest } from "./requests";

export function createCardEdits({
  deckId,
  card,
  onUpdated,
  draft,
  setBusyAction,
  setError,
  setNotice,
  setSaving,
}: CardEditorRequest & { setSaving: (value: boolean) => void }) {
  const {
    lemma,
    originalForm,
    partOfSpeech,
    gloss,
    translation,
    sourceText,
    sourceTranslation,
    difficulty,
    tagsText,
    examples,
    accent,
    ipa,
    spanishApprox,
    syllablesText,
    selectedVariant,
    voice,
    speed,
    syncFromCard,
  } = draft;

  async function saveTextChanges(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    const parsedTags = tagsText
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 8);
    const cleanedExamples = examples
      .map((e) => ({ text: e.text.trim(), translation: e.translation.trim() }))
      .filter((e) => e.text && e.translation)
      .slice(0, 4);
    if (!cleanedExamples.length) {
      setError("La tarjeta debe conservar al menos un ejemplo completo.");
      setSaving(false);
      return;
    }
    try {
      const res = await apiJson<{ card?: StudyCard }>(
        `/api/decks/${deckId}`,
        "PATCH",
        {
          action: "edit",
          cardId: card.id,
          edit: {
            revision: card.revision,
            lemma: lemma.trim(),
            originalForm: originalForm.trim(),
            partOfSpeech: partOfSpeech.trim(),
            gloss: gloss.trim(),
            translation: translation.trim(),
            sourceText: sourceText.trim(),
            sourceTranslation: sourceTranslation.trim(),
            examples: cleanedExamples,
            difficulty,
            tags: parsedTags,
            phonetics: ipa.trim()
              ? {
                  ipa: ipa.trim(),
                  spanishApprox: spanishApprox.trim() || undefined,
                  syllables: syllablesText
                    .split(/[·.\-]+/)
                    .map((s) => s.trim())
                    .filter(Boolean),
                  accent,
                  selectedVariantIndex: selectedVariant,
                }
              : undefined,
          },
        },
      );
      if (res.card) syncFromCard(res.card);
      await onUpdated();
      setNotice("Cambios guardados en la tarjeta.");
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Error al guardar.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function regenerateField(
    field: "example" | "translation" | "meaning" | "phonetics",
  ) {
    setBusyAction(`regen-${field}`);
    setError("");
    setNotice("");
    try {
      const res = await apiJson<{ card: StudyCard }>(
        `/api/decks/${deckId}/cards/${card.id}`,
        "POST",
        {
          action: "regenerateField",
          field,
          revision: card.revision,
          accent,
        },
      );
      syncFromCard(res.card);
      await onUpdated();
      setNotice("Campo regenerado sin sobrescribir el resto.");
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "No se pudo regenerar.",
      );
    } finally {
      setBusyAction("");
    }
  }

  async function regenAudio(roles: ("word" | "source" | "example")[]) {
    setBusyAction(`audio-${roles.join("-")}`);
    setError("");
    setNotice("");
    try {
      if (!voice) await draft.flush();
      const res = await apiJson<{ card: StudyCard }>(
        `/api/decks/${deckId}/cards/${card.id}`,
        "POST",
        {
          action: "regenerateAudio",
          roles,
          voice: voice || undefined,
          speed,
          exampleIndex: 0,
        },
      );
      syncFromCard(res.card);
      await onUpdated();
      setNotice("Audio regenerado con Kokoro.");
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Error en síntesis de audio.",
      );
    } finally {
      setBusyAction("");
    }
  }

  return { saveTextChanges, regenerateField, regenAudio };
}
