"use client";

import { useState } from "react";
import { maxPastedCharacters } from "../../../../src/domain/contracts";
import { ReadingFilePicker } from "../../reader/library/reading-file-picker";
import { SelectMenu } from "../../ui/select-menu";

export type SourceKind = "text" | "url" | "file";

const SOURCE_LABELS: [SourceKind, string][] = [
  ["url", "Enlace"],
  ["text", "Texto"],
  ["file", "Documento"],
];

export const LEVEL_OPTIONS = [
  { value: "A1", label: "A1 · Principiante" },
  { value: "A2", label: "A2 · Básico" },
  { value: "B1", label: "B1 · Intermedio" },
  { value: "B2", label: "B2 · Intermedio alto" },
  { value: "C1", label: "C1 · Avanzado" },
  { value: "C2", label: "C2 · Maestría" },
];

const VOICE_OPTIONS = [
  { value: "", label: "Usar mi preferencia de Ajustes" },
  { value: "af_heart", label: "Estados Unidos · Heart" },
  { value: "am_michael", label: "Estados Unidos · Michael" },
  { value: "bf_emma", label: "Reino Unido · Emma" },
  { value: "bm_george", label: "Reino Unido · George" },
];

const SPEED_OPTIONS = [
  { value: "0.85", label: "0,85× (más pausada)" },
  { value: "1", label: "1× (natural)" },
  { value: "1.15", label: "1,15× (ágil)" },
];

export function SourceKindToggle({
  kind,
  urlEnabled,
  disabled,
  onChange,
}: {
  kind: SourceKind;
  urlEnabled: boolean;
  disabled: boolean;
  onChange: (kind: SourceKind) => void;
}) {
  return (
    <div
      className="segmented source-segment"
      role="group"
      aria-label="Tipo de fuente"
    >
      <input type="hidden" name="sourceKind" value={kind} />
      {SOURCE_LABELS.filter(([value]) => urlEnabled || value !== "url").map(
        ([value, label]) => (
          <button
            key={value}
            type="button"
            className={kind === value ? "seg-btn active" : "seg-btn"}
            aria-pressed={kind === value}
            disabled={disabled}
            onClick={() => onChange(value)}
          >
            {label}
          </button>
        ),
      )}
    </div>
  );
}

export function SourceInput({
  kind,
  busy,
  url,
  locked,
  onUrl,
}: {
  kind: SourceKind;
  busy: boolean;
  url: string;
  locked: boolean;
  onUrl: (url: string) => void;
}) {
  if (kind === "text") {
    return (
      <label>
        Texto en inglés
        <textarea
          name="source"
          rows={7}
          placeholder="Párrafo, escena o capítulo…"
          minLength={20}
          maxLength={maxPastedCharacters}
          required
        />
        <small>De 20 a 60.000 caracteres.</small>
      </label>
    );
  }
  if (kind === "file") {
    return (
      <div>
        <ReadingFilePicker disabled={busy} />
        <small>El mazo se prepara con los primeros 60.000 caracteres.</small>
      </div>
    );
  }
  return (
    <label>
      Enlace a la lectura
      <input
        name="source"
        type="url"
        value={url}
        readOnly={locked}
        onChange={(event) => onUrl(event.target.value)}
        placeholder="https://…"
        maxLength={2048}
        required
      />
      <small>
        Si la página requiere iniciar sesión, pega un fragmento o sube el
        archivo.
      </small>
    </label>
  );
}

export function CardCountPicker({
  max,
  requested,
  reviewing,
  onChange,
}: {
  max: number;
  requested: number;
  reviewing: boolean;
  onChange: (count: number) => void;
}) {
  const presets = [...new Set([10, 25, 30, 50, 70, 100, max])].filter(
    (preset) => preset <= max,
  );
  const label = (preset: number) =>
    preset === max
      ? `${preset} · ${reviewing ? "Todos los disponibles" : "Límite actual"}`
      : preset === 10
        ? "10 · Rápido"
        : String(preset);
  return (
    <label>
      Cantidad de tarjetas (hasta {max})
      <div className="count-picker">
        {presets.map((preset) => (
          <button
            key={preset}
            type="button"
            className={`pill-btn ${requested === preset ? "active" : ""}`}
            aria-pressed={requested === preset}
            onClick={() => onChange(preset)}
          >
            {label(preset)}
          </button>
        ))}
        <input
          name="count"
          type="number"
          min={1}
          max={max}
          value={requested}
          onChange={(event) =>
            onChange(
              Math.max(1, Math.min(max, Number(event.target.value) || 1)),
            )
          }
          aria-label="Cantidad exacta de tarjetas"
          required
        />
      </div>
    </label>
  );
}

export function AdvancedVoiceOptions() {
  const [voice, setVoice] = useState("");
  const [speed, setSpeed] = useState("1");
  return (
    <details>
      <summary>Opciones avanzadas</summary>
      <div className="form-grid">
        <SelectMenu
          label="Voz de pronunciación"
          name="voice"
          value={voice}
          options={VOICE_OPTIONS}
          onChange={setVoice}
        />
        <SelectMenu
          label="Velocidad de pronunciación"
          name="speed"
          value={speed}
          options={SPEED_OPTIONS}
          onChange={setSpeed}
        />
      </div>
    </details>
  );
}
