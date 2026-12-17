"use client";

import {
  lineHeightPixels,
  readerLimits,
  type ReaderSettings,
  type ReaderWeight,
} from "../../../../src/domain/reader-settings";

export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T | null;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="reader-set-row">
      <span className="reader-set-label">{label}</span>
      <div className="reader-segmented" role="group" aria-label={label}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Toggle({
  label,
  checked,
  disabled,
  hint,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  hint?: string;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="learning-switch reader-toggle">
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <input
        role="switch"
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <i aria-hidden="true" />
    </label>
  );
}

export function Slider({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="reader-slider">
      <span>
        {label}
        <output>{display}</output>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

/** Fine-grained typography and light controls, collapsed by default. */
export function AdvancedReaderSettings({
  settings,
  onChange,
}: {
  settings: ReaderSettings;
  onChange: <K extends keyof ReaderSettings>(
    key: K,
    value: ReaderSettings[K],
  ) => void;
}) {
  return (
    <details className="reader-more">
      <summary>Más</summary>
      <div className="reader-more-body">
        <Slider
          label="Interlineado (px)"
          value={lineHeightPixels(settings)}
          min={readerLimits.lineHeightPx.min}
          max={readerLimits.lineHeightPx.max}
          step={1}
          display={`${lineHeightPixels(settings)} px`}
          onChange={(value) => onChange("lineHeightPx", value)}
        />
        <Slider
          label="Espaciado entre párrafos (em)"
          value={settings.paragraphGap}
          min={readerLimits.paragraphGap.min}
          max={readerLimits.paragraphGap.max}
          step={0.05}
          display={`${settings.paragraphGap.toFixed(2)} em`}
          onChange={(value) => onChange("paragraphGap", value)}
        />
        <Slider
          label="Espaciado entre letras (px)"
          value={settings.letterSpacing}
          min={readerLimits.letterSpacing.min}
          max={readerLimits.letterSpacing.max}
          step={0.1}
          display={`${settings.letterSpacing.toFixed(1)} px`}
          onChange={(value) => onChange("letterSpacing", value)}
        />
        <Slider
          label="Margen lateral"
          value={settings.margin}
          min={readerLimits.margin.min}
          max={readerLimits.margin.max}
          step={2}
          display={`${settings.margin} px`}
          onChange={(value) => onChange("margin", value)}
        />
        <Slider
          label="Brillo de pantalla"
          value={settings.brightness}
          min={40}
          max={100}
          step={5}
          display={`${settings.brightness} %`}
          onChange={(value) => onChange("brightness", value)}
        />
        <Slider
          label="Filtro cálido nocturno"
          value={settings.warmth}
          min={0}
          max={40}
          step={5}
          display={`${settings.warmth} %`}
          onChange={(value) => onChange("warmth", value)}
        />
        <Segmented<ReaderWeight>
          label="Peso"
          value={settings.weight}
          options={[
            { value: 400, label: "400" },
            { value: 500, label: "500" },
            { value: 600, label: "600" },
            { value: 700, label: "700" },
          ]}
          onChange={(value) => onChange("weight", value)}
        />
      </div>
    </details>
  );
}
