"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import type { ImageAsset } from "../../src/domain/contracts";
import type { DeckDetail, StudyCard, VoiceId } from "../../src/domain/decks";
import { AudioControl } from "./audio-player";
import {
  CheckIcon,
  ImageIcon,
  RefreshIcon,
  SearchIcon,
  TrashIcon,
} from "./icons";

type CandidateWithMeta = ImageAsset & { score?: number; reason?: string };

async function apiJson<T>(
  path: string,
  method: string,
  body?: unknown,
): Promise<T> {
  const response = await fetch(path, {
    method,
    cache: "no-store",
    ...(body
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "No se pudo completar la operación.");
  }
  return data;
}

export function CardEditor({
  deckId,
  card,
  onUpdated,
  onClose,
}: {
  deckId: string;
  card: StudyCard;
  onUpdated: () => Promise<DeckDetail>;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"text" | "examples" | "phonetics" | "image">(
    "text",
  );
  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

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

  // Phonetics & Audio
  const [accent, setAccent] = useState<"en-US" | "en-GB">(
    card.phonetics?.accent ?? "en-US",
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
  const [voice, setVoice] = useState<VoiceId>(
    (card.audio?.[0]?.voice as VoiceId) ||
      (accent === "en-GB" ? "bf_emma" : "af_heart"),
  );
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
      const res = await apiJson<{ card: StudyCard }>(
        `/api/decks/${deckId}/cards/${card.id}`,
        "POST",
        {
          action: "regenerateAudio",
          roles,
          voice,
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

  async function runImageSearch() {
    setBusyAction("search-images");
    setError("");
    setNotice("");
    try {
      const res = await apiJson<{ candidates: CandidateWithMeta[] }>(
        `/api/decks/${deckId}/cards/${card.id}`,
        "POST",
        { action: "searchImages", query: imageQuery },
      );
      setCandidates(res.candidates);
      if (!res.candidates.length) {
        setNotice(
          "No encontramos candidatos con licencia libre para esa consulta.",
        );
      }
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Error buscando imágenes.",
      );
    } finally {
      setBusyAction("");
    }
  }

  async function selectImage(asset: ImageAsset) {
    setBusyAction("select-image");
    setError("");
    setNotice("");
    try {
      const res = await apiJson<{ card: StudyCard }>(
        `/api/decks/${deckId}/cards/${card.id}`,
        "POST",
        { action: "selectImage", asset },
      );
      syncFromCard(res.card);
      await onUpdated();
      setNotice("Imagen conceptual actualizada.");
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "No se pudo asignar la imagen.",
      );
    } finally {
      setBusyAction("");
    }
  }

  async function regenerateImage() {
    setBusyAction("regen-image");
    setError("");
    setNotice("");
    try {
      const res = await apiJson<{ card: StudyCard }>(
        `/api/decks/${deckId}/cards/${card.id}`,
        "POST",
        { action: "regenerateImage" },
      );
      syncFromCard(res.card);
      await onUpdated();
      setNotice(
        res.card.imageStatus === "attached"
          ? "Nueva imagen asignada."
          : "Ningún candidato alcanzó el umbral de relevancia. Puedes elegir manualmente abajo.",
      );
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Error regenerando imagen.",
      );
    } finally {
      setBusyAction("");
    }
  }

  async function removeImage() {
    setBusyAction("remove-image");
    setError("");
    setNotice("");
    try {
      const res = await apiJson<{ card: StudyCard }>(
        `/api/decks/${deckId}/cards/${card.id}`,
        "POST",
        { action: "removeImage" },
      );
      syncFromCard(res.card);
      await onUpdated();
      setNotice("Imagen eliminada de la tarjeta.");
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "No se pudo quitar la imagen.",
      );
    } finally {
      setBusyAction("");
    }
  }

  async function uploadImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setBusyAction("upload-image");
    setError("");
    setNotice("");
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch(
        `/api/decks/${deckId}/cards/${card.id}/image-upload`,
        { method: "POST", body: form },
      );
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "No se pudo subir la imagen.");
      }
      syncFromCard(data.card);
      await onUpdated();
      setNotice("Imagen propia guardada.");
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Error subiendo imagen.",
      );
    } finally {
      setBusyAction("");
      event.target.value = "";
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

  return (
    <div className="editor-shell">
      <div
        className="editor-tabs"
        role="tablist"
        aria-label="Secciones de la tarjeta"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "text"}
          className={tab === "text" ? "tab active" : "tab"}
          onClick={() => setTab("text")}
        >
          Significado y contexto
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "examples"}
          className={tab === "examples" ? "tab active" : "tab"}
          onClick={() => setTab("examples")}
        >
          Ejemplos ({examples.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "phonetics"}
          className={tab === "phonetics" ? "tab active" : "tab"}
          onClick={() => setTab("phonetics")}
        >
          Fonética y audio
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "image"}
          className={tab === "image" ? "tab active" : "tab"}
          onClick={() => setTab("image")}
        >
          Imagen conceptual
        </button>
      </div>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="notice" role="status">
          <CheckIcon size={14} /> {notice}
        </p>
      )}

      {tab === "text" && (
        <form className="form" onSubmit={(e) => void saveTextChanges(e)}>
          <div className="form-grid">
            <label>
              Lema (forma base)
              <input
                value={lemma}
                onChange={(e) => setLemma(e.target.value)}
                required
                maxLength={120}
              />
            </label>
            <label>
              Forma en el texto
              <input
                value={originalForm}
                onChange={(e) => setOriginalForm(e.target.value)}
                required
                maxLength={120}
              />
            </label>
          </div>
          <div className="form-grid">
            <label>
              Categoría gramatical
              <input
                value={partOfSpeech}
                onChange={(e) => setPartOfSpeech(e.target.value)}
                required
                maxLength={60}
              />
            </label>
            <label>
              Dificultad
              <select
                value={difficulty}
                onChange={(e) =>
                  setDifficulty(e.target.value as "low" | "medium" | "high")
                }
              >
                <option value="low">Baja</option>
                <option value="medium">Media</option>
                <option value="high">Alta</option>
              </select>
            </label>
          </div>
          <label>
            Traducción al español
            <input
              value={translation}
              onChange={(e) => setTranslation(e.target.value)}
              required
              maxLength={500}
            />
          </label>
          <label>
            Significado contextual (inglés)
            <input
              value={gloss}
              onChange={(e) => setGloss(e.target.value)}
              required
              maxLength={500}
            />
          </label>
          <label>
            Oración original del texto
            <textarea
              rows={2}
              value={sourceText}
              onChange={(e) => setSourceText(e.target.value)}
              required
              maxLength={600}
            />
            {card.evidence.originalQuote &&
              card.evidence.originalQuote !== sourceText && (
                <small>
                  Cita original conservada: «{card.evidence.originalQuote}»
                </small>
              )}
          </label>
          <label>
            Traducción de la oración original
            <textarea
              rows={2}
              value={sourceTranslation}
              onChange={(e) => setSourceTranslation(e.target.value)}
              required
              maxLength={600}
            />
          </label>
          <label>
            Etiquetas (separadas por coma)
            <input
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="verb, novela, B1"
              maxLength={160}
            />
          </label>
          <div className="action-bar">
            <button
              className="primary"
              disabled={saving || Boolean(busyAction)}
            >
              {saving ? "Guardando…" : "Guardar cambios"}
            </button>
            <button
              type="button"
              className="secondary icon-btn"
              disabled={Boolean(busyAction)}
              onClick={() => void regenerateField("meaning")}
            >
              <RefreshIcon />
              <span>
                {busyAction === "regen-meaning"
                  ? "Regenerando…"
                  : "Regenerar significado"}
              </span>
            </button>
            <button
              type="button"
              className="secondary icon-btn"
              disabled={Boolean(busyAction)}
              onClick={() => void regenerateField("translation")}
            >
              <RefreshIcon />
              <span>
                {busyAction === "regen-translation"
                  ? "Traduciendo…"
                  : "Regenerar traducciones"}
              </span>
            </button>
            <button type="button" className="ghost" onClick={onClose}>
              Cerrar
            </button>
          </div>
        </form>
      )}

      {tab === "examples" && (
        <form className="form" onSubmit={(e) => void saveTextChanges(e)}>
          {examples.map((ex, idx) => (
            <div className="subcard" key={idx}>
              <div className="subcard-head">
                <strong>Ejemplo {idx + 1}</strong>
                {examples.length > 1 && (
                  <button
                    type="button"
                    className="ghost-danger"
                    onClick={() =>
                      setExamples(examples.filter((_, i) => i !== idx))
                    }
                  >
                    Quitar
                  </button>
                )}
              </div>
              <label>
                Oración en inglés
                <input
                  value={ex.text}
                  onChange={(e) => {
                    const next = [...examples];
                    next[idx] = { ...next[idx], text: e.target.value };
                    setExamples(next);
                  }}
                  required
                  maxLength={600}
                />
              </label>
              <label>
                Traducción al español
                <input
                  value={ex.translation}
                  onChange={(e) => {
                    const next = [...examples];
                    next[idx] = { ...next[idx], translation: e.target.value };
                    setExamples(next);
                  }}
                  required
                  maxLength={600}
                />
              </label>
            </div>
          ))}
          <div className="action-bar">
            <button
              className="primary"
              disabled={saving || Boolean(busyAction)}
            >
              {saving ? "Guardando…" : "Guardar ejemplos"}
            </button>
            {examples.length < 4 && (
              <button
                type="button"
                className="secondary"
                onClick={() =>
                  setExamples([...examples, { text: "", translation: "" }])
                }
              >
                + Añadir ejemplo
              </button>
            )}
            <button
              type="button"
              className="secondary icon-btn"
              disabled={Boolean(busyAction)}
              onClick={() => void regenerateField("example")}
            >
              <RefreshIcon />
              <span>
                {busyAction === "regen-example"
                  ? "Generando…"
                  : "Regenerar ejemplo 1"}
              </span>
            </button>
          </div>
        </form>
      )}

      {tab === "phonetics" && (
        <div className="form">
          <form className="form" onSubmit={(e) => void saveTextChanges(e)}>
            <div className="phonetics-provenance subcard">
              <div className="badge-row">
                <span className="pill">
                  {accent === "en-GB"
                    ? "Inglés británico"
                    : "Inglés estadounidense"}
                </span>
                <span
                  className={`pill ${
                    card.phonetics?.verification === "verified"
                      ? "pill-verified"
                      : "pill-estimate"
                  }`}
                >
                  {card.phonetics?.verification === "verified"
                    ? "Verificada · CMUdict"
                    : card.phonetics?.verification === "estimated"
                      ? "Estimada"
                      : "Sin fuente"}
                </span>
              </div>
              {card.phonetics?.provenance && (
                <small>
                  Fuente: {card.phonetics.provenance.source} (
                  {card.phonetics.provenance.version})
                  {card.phonetics.provenance.note
                    ? ` — ${card.phonetics.provenance.note}`
                    : ""}
                </small>
              )}
            </div>

            {card.phonetics?.variants && card.phonetics.variants.length > 1 && (
              <label>
                Variante contextual de pronunciación (heterónimo)
                <select
                  value={
                    typeof selectedVariant === "number"
                      ? String(selectedVariant)
                      : ""
                  }
                  onChange={(e) => handleVariantChange(e.target.value)}
                >
                  {card.phonetics.variants.map((v, idx) => (
                    <option key={v.entryKey + idx} value={String(idx)}>
                      {v.ipa} — {v.senseHint || v.posHint || v.entryKey} (
                      {v.accent})
                    </option>
                  ))}
                </select>
              </label>
            )}

            <div className="form-grid">
              <label>
                Transcripción IPA
                <input
                  className="mono"
                  value={ipa}
                  onChange={(e) => setIpa(e.target.value)}
                  maxLength={160}
                />
              </label>
              <label>
                Acento
                <select
                  value={accent}
                  onChange={(e) => {
                    const nextAccent = e.target.value as "en-US" | "en-GB";
                    setAccent(nextAccent);
                    setVoice(nextAccent === "en-GB" ? "bf_emma" : "af_heart");
                  }}
                >
                  <option value="en-US">Estados Unidos (en-US)</option>
                  <option value="en-GB">Reino Unido (en-GB)</option>
                </select>
              </label>
            </div>

            <div className="form-grid">
              <label>
                Aproximación para hispanohablantes (opcional)
                <input
                  value={spanishApprox}
                  onChange={(e) => setSpanishApprox(e.target.value)}
                  placeholder="Ej. TÉ-le-skoup (aproximación)"
                  maxLength={160}
                />
              </label>
              <label>
                Separación silábica (IPA)
                <input
                  className="mono"
                  value={syllablesText}
                  onChange={(e) => setSyllablesText(e.target.value)}
                  placeholder="ˈtɛl · ə · skoʊp"
                  maxLength={160}
                />
              </label>
            </div>

            <div className="action-bar">
              <button
                className="primary"
                disabled={saving || Boolean(busyAction)}
              >
                {saving ? "Guardando…" : "Guardar fonética"}
              </button>
              <button
                type="button"
                className="secondary icon-btn"
                disabled={Boolean(busyAction)}
                onClick={() => void regenerateField("phonetics")}
              >
                <RefreshIcon />
                <span>
                  {busyAction === "regen-phonetics"
                    ? "Calculando…"
                    : "Recalcular desde diccionario"}
                </span>
              </button>
            </div>
          </form>

          <div className="subcard form">
            <strong>Síntesis de audio (Kokoro)</strong>
            <div className="form-grid">
              <label>
                Voz y acento
                <select
                  value={voice}
                  onChange={(e) => setVoice(e.target.value as VoiceId)}
                >
                  <option value="af_heart">Heart · EE. UU. (femenina)</option>
                  <option value="am_michael">
                    Michael · EE. UU. (masculina)
                  </option>
                  <option value="bf_emma">Emma · Reino Unido (femenina)</option>
                  <option value="bm_george">
                    George · Reino Unido (masculina)
                  </option>
                </select>
              </label>
              <label>
                Velocidad de generación
                <select
                  value={String(speed)}
                  onChange={(e) => setSpeed(Number(e.target.value))}
                >
                  <option value="0.85">0,85×</option>
                  <option value="1">1×</option>
                  <option value="1.15">1,15×</option>
                </select>
              </label>
            </div>

            <div className="audio-editor-grid">
              <div className="audio-editor-item">
                <AudioControl
                  deckId={deckId}
                  card={card}
                  role="word"
                  text={card.originalForm}
                  label="Palabra"
                  compact
                />
                <button
                  type="button"
                  className="secondary icon-btn"
                  disabled={Boolean(busyAction)}
                  onClick={() => void regenAudio(["word"])}
                >
                  <RefreshIcon />
                  <span>
                    {busyAction === "audio-word" ? "Generando…" : "Regenerar"}
                  </span>
                </button>
              </div>
              <div className="audio-editor-item">
                <AudioControl
                  deckId={deckId}
                  card={card}
                  role="source"
                  text={card.evidence.text}
                  label="Oración original"
                  compact
                />
                <button
                  type="button"
                  className="secondary icon-btn"
                  disabled={Boolean(busyAction)}
                  onClick={() => void regenAudio(["source"])}
                >
                  <RefreshIcon />
                  <span>
                    {busyAction === "audio-source" ? "Generando…" : "Regenerar"}
                  </span>
                </button>
              </div>
              <div className="audio-editor-item">
                <AudioControl
                  deckId={deckId}
                  card={card}
                  role="example"
                  text={card.examples[0]?.text ?? ""}
                  label="Ejemplo"
                  compact
                />
                <button
                  type="button"
                  className="secondary icon-btn"
                  disabled={Boolean(busyAction)}
                  onClick={() => void regenAudio(["example"])}
                >
                  <RefreshIcon />
                  <span>
                    {busyAction === "audio-example"
                      ? "Generando…"
                      : "Regenerar"}
                  </span>
                </button>
              </div>
            </div>
            <button
              type="button"
              className="secondary icon-btn"
              disabled={Boolean(busyAction)}
              onClick={() => void regenAudio(["word", "source", "example"])}
            >
              <RefreshIcon />
              <span>
                {busyAction === "audio-word-source-example"
                  ? "Regenerando los 3 audios…"
                  : "Regenerar los 3 audios con esta voz"}
              </span>
            </button>
          </div>
        </div>
      )}

      {tab === "image" && (
        <div className="form">
          {card.visual && (
            <div className="subcard">
              <div className="badge-row">
                <span className="pill">
                  Estrategia:{" "}
                  {card.visual.visualStrategy === "generate"
                    ? "Ilustración IA (concepto/acción)"
                    : card.visual.visualStrategy === "none"
                      ? "Sin imagen (gramatical)"
                      : "Búsqueda en internet (objeto concreto)"}
                </span>
                {card.imageResolution && (
                  <span
                    className={
                      card.imageResolution.outcome === "generated" ||
                      card.imageResolution.outcome === "reused" ||
                      card.imageResolution.outcome === "retrieved"
                        ? "pill pill-verified"
                        : card.imageResolution.outcome === "pending"
                          ? "pill pill-estimate"
                          : "pill"
                    }
                  >
                    {card.imageResolution.outcome === "generated"
                      ? "Generada por IA"
                      : card.imageResolution.outcome === "reused"
                        ? "Reutilizada desde caché"
                        : card.imageResolution.outcome === "fallback_retrieved"
                          ? "Respaldo web (no generada por IA)"
                          : card.imageResolution.outcome === "pending"
                            ? "Generación pendiente"
                            : card.imageResolution.outcome === "retrieved"
                              ? "Recuperada de internet"
                              : card.imageResolution.outcome === "rejected"
                                ? "Rechazada por relevancia"
                                : "Omitida"}
                  </span>
                )}
              </div>
              {card.visual.reasoning && <small>{card.visual.reasoning}</small>}
              {card.visual.visualDescription && (
                <small>Escena objetivo: {card.visual.visualDescription}</small>
              )}
              {card.visual.requiredVisualElements?.length ? (
                <small>
                  Elementos clave:{" "}
                  {card.visual.requiredVisualElements.join(", ")}
                </small>
              ) : null}
              {card.visual.forbiddenAssociations?.length ? (
                <small>
                  Excluye: {card.visual.forbiddenAssociations.join(", ")}
                </small>
              ) : null}
            </div>
          )}

          {card.image?.assetKey ? (
            <div className="current-image subcard">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                className="editor-preview-img"
                src={`/api/decks/${deckId}/media/${card.image.assetKey}`}
                alt={card.visual?.concept || card.image.title}
              />
              <div className="image-meta-col">
                <strong>{card.image.title.replace(/^File:/, "")}</strong>
                <small>
                  {card.image.source === "generated"
                    ? `Ilustración generada por IA · ${card.image.creator}`
                    : card.image.isSemanticFallback
                      ? `Respaldo semántico desde ${card.image.source} (no generada por IA) · Autor: ${card.image.creator}`
                      : `Fuente: ${card.image.source} · Autor: ${card.image.creator}`}
                </small>
                <small>
                  Licencia:{" "}
                  {card.image.licenseUrl ? (
                    <a
                      href={card.image.licenseUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {card.image.license}
                    </a>
                  ) : (
                    card.image.license
                  )}
                  {card.image.sourceUrl && (
                    <>
                      {" "}
                      ·{" "}
                      <a
                        href={card.image.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Ver página original
                      </a>
                    </>
                  )}
                </small>
                <div className="action-bar">
                  <button
                    type="button"
                    className="ghost-danger icon-btn"
                    disabled={Boolean(busyAction)}
                    onClick={() => void removeImage()}
                  >
                    <TrashIcon />
                    <span>Quitar imagen</span>
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="subcard">
              <p className="muted">
                {card.imageStatus === "pending"
                  ? "Generación visual pendiente: requiere un generador autorizado sin costo en Ajustes o puedes subir/seleccionar una imagen manualmente."
                  : "Esta tarjeta no tiene imagen adjunta todavía. Busca por concepto, regenera o sube una imagen propia."}
              </p>
              {card.imageResolution?.reason && (
                <small>{card.imageResolution.reason}</small>
              )}
              {card.visual?.generationPrompt &&
                card.visual.visualStrategy === "generate" && (
                  <small>Prompt sugerido: {card.visual.generationPrompt}</small>
                )}
            </div>
          )}

          <div className="image-search-bar">
            <input
              value={imageQuery}
              onChange={(e) => setImageQuery(e.target.value)}
              placeholder="Buscar escena o concepto en inglés (ej. drawing sword)"
              aria-label="Consulta de imagen en inglés"
              maxLength={120}
            />
            <button
              type="button"
              className="secondary icon-btn"
              disabled={Boolean(busyAction) || !imageQuery.trim()}
              onClick={() => void runImageSearch()}
            >
              <SearchIcon />
              <span>
                {busyAction === "search-images" ? "Buscando…" : "Buscar"}
              </span>
            </button>
            <button
              type="button"
              className="secondary icon-btn"
              disabled={Boolean(busyAction)}
              onClick={() => void regenerateImage()}
            >
              <RefreshIcon />
              <span>
                {busyAction === "regen-image" ? "Buscando…" : "Auto-elegir"}
              </span>
            </button>
            <label className="secondary upload-label icon-btn">
              <ImageIcon />
              <span>
                {busyAction === "upload-image" ? "Subiendo…" : "Subir imagen"}
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => void uploadImage(e)}
                hidden
              />
            </label>
          </div>

          {candidates.length > 0 && (
            <div className="candidates-grid">
              {candidates.map((cand, index) => (
                <button
                  key={(cand.imageUrl || cand.title) + index}
                  type="button"
                  className="candidate-card"
                  disabled={Boolean(busyAction)}
                  onClick={() => void selectImage(cand)}
                >
                  {cand.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={cand.imageUrl} alt={cand.title} loading="lazy" />
                  ) : null}
                  <span className="candidate-title">
                    {cand.title.replace(/^File:/, "")}
                  </span>
                  <small>
                    {cand.source} · {cand.license}
                  </small>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
