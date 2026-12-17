"use client";

import { useEffect, useId, useRef, type RefObject } from "react";
import { Minus, Plus, RotateCcw } from "lucide-react";
import {
  readerLimits,
  readerSpacings,
  readerThemes,
  spacingPreset,
  type ReaderAlign,
  type ReaderFontFamily,
  type ReaderSettings,
  type ReaderSpacing,
  type ReaderWidth,
} from "../../../../src/domain/reader-settings";
import { SelectMenu, type SelectMenuOption } from "../../ui/select-menu";
import { ICON, READER_FONTS } from "./reader-chrome";
import { useDialogFocus } from "./reader-hooks";
import {
  AdvancedReaderSettings,
  Segmented,
  Slider,
  Toggle,
} from "./settings-controls";

const FONT_OPTIONS: SelectMenuOption<ReaderFontFamily>[] = READER_FONTS.map(
  (font) => ({
    value: font.id,
    label: font.label,
    style: { fontFamily: font.css },
  }),
);

export function ReaderSettingsPopover({
  settings,
  wakeLockSupported,
  autoScroll,
  onAutoScroll,
  onChange,
  onReset,
  onClose,
  trigger,
}: {
  settings: ReaderSettings;
  wakeLockSupported: boolean;
  autoScroll: boolean;
  onAutoScroll: (value: boolean) => void;
  onChange: <K extends keyof ReaderSettings>(
    key: K,
    value: ReaderSettings[K],
  ) => void;
  onReset: () => void;
  onClose: () => void;
  trigger: RefObject<HTMLButtonElement | null>;
}) {
  const panel = useRef<HTMLElement>(null);
  const title = useId();
  useDialogFocus(panel, { onClose, trap: false });
  useEffect(() => {
    function outside(event: PointerEvent) {
      const target = event.target;
      if (
        target instanceof Node &&
        !panel.current?.contains(target) &&
        !trigger.current?.contains(target)
      )
        onClose();
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [onClose, trigger]);

  const light = readerThemes.filter((theme) => theme.kind === "light");
  const dark = readerThemes.filter((theme) => theme.kind === "dark");
  const system = readerThemes.filter((theme) => theme.kind === "system");
  const swatches = (list: typeof readerThemes) => (
    <div className="reader-swatches">
      {list.map((theme) => (
        <button
          key={theme.id}
          type="button"
          className="reader-swatch"
          data-theme-id={theme.id}
          aria-pressed={settings.theme === theme.id}
          aria-label={`Tema ${theme.label}`}
          title={theme.label}
          style={{ background: theme.bg, color: theme.fg }}
          onClick={() => onChange("theme", theme.id)}
        >
          Aa
        </button>
      ))}
    </div>
  );

  return (
    <>
      <div className="reader-sheet-scrim" aria-hidden="true" />
      <section
        ref={panel}
        className="reader-settings"
        role="dialog"
        aria-labelledby={title}
      >
        <span className="reader-sheet-grip" aria-hidden="true" />
        <header className="reader-settings-head">
          <h2 id={title}>Ajustes de lectura</h2>
          <button type="button" className="reader-reset" onClick={onReset}>
            <RotateCcw {...ICON} />
            Restablecer
          </button>
        </header>

        <div className="reader-set-block">
          <span className="reader-set-label">Según el sistema</span>
          {swatches(system)}
          <span className="reader-set-label">Claros</span>
          {swatches(light)}
          <span className="reader-set-label">Oscuros</span>
          {swatches(dark)}
        </div>

        <div className="reader-set-row">
          <span className="reader-set-label">Tamaño</span>
          <div className="reader-size">
            <button
              type="button"
              aria-label="Reducir tamaño de letra"
              disabled={settings.font <= readerLimits.font.min}
              onClick={() => onChange("font", settings.font - 1)}
            >
              <Minus {...ICON} />
            </button>
            <output aria-live="polite">{settings.font}</output>
            <button
              type="button"
              aria-label="Aumentar tamaño de letra"
              disabled={settings.font >= readerLimits.font.max}
              onClick={() => onChange("font", settings.font + 1)}
            >
              <Plus {...ICON} />
            </button>
          </div>
        </div>

        <div className="reader-set-row">
          <span className="reader-set-label" id={`${title}-font`}>
            Fuente
          </span>
          <SelectMenu
            className="reader-select"
            labelledBy={`${title}-font`}
            value={settings.fontFamily}
            options={FONT_OPTIONS}
            onChange={(font) => onChange("fontFamily", font)}
          />
        </div>

        <Segmented<ReaderSpacing>
          label="Interlineado"
          value={spacingPreset(settings)}
          options={[
            { value: "compact", label: "Compacto" },
            { value: "normal", label: "Normal" },
            { value: "wide", label: "Amplio" },
          ]}
          onChange={(value) => {
            onChange("spacing", readerSpacings[value]);
            onChange("lineHeightPx", null);
          }}
        />
        <Segmented<ReaderWidth>
          label="Ancho"
          value={settings.width}
          options={[
            { value: "auto", label: "Auto" },
            { value: "narrow", label: "Estrecho" },
            { value: "medium", label: "Medio" },
            { value: "wide", label: "Ancho" },
          ]}
          onChange={(value) => onChange("width", value)}
        />
        <Segmented<ReaderAlign>
          label="Alineación"
          value={settings.align}
          options={[
            { value: "left", label: "Izquierda" },
            { value: "center", label: "Centro" },
            { value: "right", label: "Derecha" },
            { value: "justify", label: "Justificado" },
          ]}
          onChange={(value) => onChange("align", value)}
        />

        <div className="reader-set-toggles">
          <Toggle
            label="Mantener pantalla encendida"
            hint={
              wakeLockSupported ? undefined : "No disponible en este navegador"
            }
            checked={settings.wakeLock && wakeLockSupported}
            disabled={!wakeLockSupported}
            onChange={(value) => onChange("wakeLock", value)}
          />
          <Toggle
            label="Barra de progreso"
            checked={settings.progressBar}
            onChange={(value) => onChange("progressBar", value)}
          />
          <Toggle
            label="Desplazamiento automático"
            checked={autoScroll}
            onChange={onAutoScroll}
          />
          {autoScroll && (
            <Slider
              label="Velocidad"
              value={settings.autoScrollSpeed}
              min={readerLimits.autoScrollSpeed.min}
              max={readerLimits.autoScrollSpeed.max}
              step={1}
              display={`${settings.autoScrollSpeed}`}
              onChange={(value) => onChange("autoScrollSpeed", value)}
            />
          )}
          <Toggle
            label="Resaltar vocabulario"
            checked={settings.highlights}
            onChange={(value) => onChange("highlights", value)}
          />
          <Toggle
            label="Preparar traducciones mientras leo"
            checked={settings.upcomingTranslations}
            onChange={(value) => onChange("upcomingTranslations", value)}
          />
        </div>

        <AdvancedReaderSettings settings={settings} onChange={onChange} />
      </section>
    </>
  );
}
