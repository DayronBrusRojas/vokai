import { RefreshCw } from "lucide-react";
import type { StudyCard, VoiceId } from "../../../../src/domain/decks";
import { SelectMenu, type SelectMenuOption } from "../../ui/select-menu";
import { AudioControl } from "../../study/audio-player";
const ACCENTS: SelectMenuOption<"en-US" | "en-GB">[] = [
  { value: "en-US", label: "Estados Unidos (en-US)" },
  { value: "en-GB", label: "Reino Unido (en-GB)" },
];
const VOICES: SelectMenuOption<VoiceId>[] = [
  { value: "af_heart", label: "Heart · EE. UU. (femenina)" },
  { value: "am_michael", label: "Michael · EE. UU. (masculina)" },
  { value: "bf_emma", label: "Emma · Reino Unido (femenina)" },
  { value: "bm_george", label: "George · Reino Unido (masculina)" },
];
const SPEEDS = [
  { value: "0.85", label: "0,85×" },
  { value: "1", label: "1×" },
  { value: "1.15", label: "1,15×" },
];
import type { CardEditorDraft } from "./draft";
import type { createCardEdits } from "./edits";

export function PhoneticsPanel({
  draft,
  actions,
  saving,
  busyAction,
  card,
  deckId,
}: {
  draft: Pick<
    CardEditorDraft,
    | "accent"
    | "selectedVariant"
    | "handleVariantChange"
    | "ipa"
    | "setIpa"
    | "setAccent"
    | "setVoice"
    | "spanishApprox"
    | "setSpanishApprox"
    | "syllablesText"
    | "setSyllablesText"
    | "voice"
    | "speed"
    | "setSpeed"
  >;
  actions: Pick<
    ReturnType<typeof createCardEdits>,
    "saveTextChanges" | "regenerateField" | "regenAudio"
  >;
  saving: boolean;
  busyAction: string;
  card: StudyCard;
  deckId: string;
}) {
  const {
    accent,
    selectedVariant,
    handleVariantChange,
    ipa,
    setIpa,
    setAccent,
    setVoice,
    spanishApprox,
    setSpanishApprox,
    syllablesText,
    setSyllablesText,
    voice,
    speed,
    setSpeed,
  } = draft;
  const { saveTextChanges, regenerateField, regenAudio } = actions;
  return (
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
          <SelectMenu
            label="Variante contextual de pronunciación (heterónimo)"
            value={
              typeof selectedVariant === "number" ? String(selectedVariant) : ""
            }
            options={card.phonetics.variants.map((v, idx) => ({
              value: String(idx),
              label: `${v.ipa} — ${v.senseHint || v.posHint || v.entryKey} (${v.accent})`,
            }))}
            onChange={handleVariantChange}
          />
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
          <SelectMenu
            label="Acento"
            value={accent}
            options={ACCENTS}
            onChange={(nextAccent) => {
              setAccent(nextAccent);
              setVoice(nextAccent === "en-GB" ? "bf_emma" : "af_heart");
            }}
          />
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
          <button className="primary" disabled={saving || Boolean(busyAction)}>
            {saving ? "Guardando…" : "Guardar fonética"}
          </button>
          <button
            type="button"
            className="secondary icon-btn"
            disabled={Boolean(busyAction)}
            onClick={() => void regenerateField("phonetics")}
          >
            <RefreshCw size={16} />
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
          <SelectMenu
            label="Voz y acento"
            value={voice}
            options={VOICES}
            onChange={setVoice}
          />
          <SelectMenu
            label="Velocidad de generación"
            value={String(speed)}
            options={SPEEDS}
            onChange={(value) => setSpeed(Number(value))}
          />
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
              <RefreshCw size={16} />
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
              <RefreshCw size={16} />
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
              <RefreshCw size={16} />
              <span>
                {busyAction === "audio-example" ? "Generando…" : "Regenerar"}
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
          <RefreshCw size={16} />
          <span>
            {busyAction === "audio-word-source-example"
              ? "Regenerando los 3 audios…"
              : "Regenerar los 3 audios con esta voz"}
          </span>
        </button>
      </div>
    </div>
  );
}
