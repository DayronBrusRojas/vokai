"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  AUDIOBOOK_MAX_SPEED,
  AUDIOBOOK_MIN_SPEED,
  AUDIOBOOK_VOICES_EN,
  AUDIOBOOK_VOICES_ES,
  type AudiobookSettings,
} from "./reader-audiobook";

export type ReaderAudioPlayerProps = {
  settings: AudiobookSettings;
  onSettingChange: <K extends keyof AudiobookSettings>(
    key: K,
    value: AudiobookSettings[K],
  ) => void;
  playing: boolean;
  /** Voice for the current paragraph is being translated or generated. */
  loading: boolean;
  /** Zero-based paragraph shown in the status line. */
  paragraph: number;
  paragraphCount: number;
  caption: string;
  error: string;
  onToggle: () => void;
  onPrevious: () => void;
  onNext: () => void;
  /** Stops playback and hides the player. */
  onClose: () => void;
};

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

const INTERACTIVE = "button, select, input, textarea, a";

export function ReaderAudioPlayer({
  settings,
  onSettingChange,
  playing,
  loading,
  paragraph,
  paragraphCount,
  caption,
  error,
  onToggle,
  onPrevious,
  onNext,
  onClose,
}: ReaderAudioPlayerProps) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLElement>(null);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const popoverId = useId();
  // The slider only commits on release: every change restarts the paragraph.
  const [draftSpeed, setDraftSpeed] = useState<number | null>(null);
  const speed = draftSpeed ?? settings.speed;
  const spanish = settings.lang === "es";
  const voices = spanish ? AUDIOBOOK_VOICES_ES : AUDIOBOOK_VOICES_EN;
  const voiceValue = spanish ? settings.voiceEs : settings.voiceEn;

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  function commitSpeed() {
    if (draftSpeed === null) return;
    const value = draftSpeed;
    setDraftSpeed(null);
    if (value !== settings.speed) onSettingChange("speed", value);
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape" && open) {
      event.stopPropagation();
      setOpen(false);
      settingsButton.current?.focus();
      return;
    }
    if (
      (event.key === " " || event.code === "Space") &&
      !(event.target as HTMLElement).closest(INTERACTIVE)
    ) {
      event.preventDefault();
      onToggle();
    }
  }

  const status = loading
    ? "Preparando voz…"
    : `${spanish ? "Español" : "Inglés"} · Kokoro · párrafo ${paragraph + 1} de ${paragraphCount}`;
  const showCaption =
    spanish && settings.showCaption && (caption || loading) && !error;

  return (
    <section
      ref={root}
      className="reader-audiobook reader-player"
      aria-label="Reproductor de audiolibro"
      tabIndex={-1}
      onKeyDown={onKeyDown}
    >
      {open && (
        <div
          id={popoverId}
          className="reader-player-popover"
          role="dialog"
          aria-label="Ajustes de voz"
        >
          <label className="reader-player-field">
            <span>Voz</span>
            <select
              value={voiceValue}
              onChange={(e) =>
                spanish
                  ? onSettingChange(
                      "voiceEs",
                      e.target.value as AudiobookSettings["voiceEs"],
                    )
                  : onSettingChange(
                      "voiceEn",
                      e.target.value as AudiobookSettings["voiceEn"],
                    )
              }
            >
              {voices.map((voice) => (
                <option key={voice.id} value={voice.id}>
                  {voice.label}
                </option>
              ))}
            </select>
          </label>

          <div className="reader-player-field" role="group" aria-label="Idioma">
            <span>Idioma</span>
            <div className="reader-player-segment">
              <button
                type="button"
                aria-pressed={spanish}
                onClick={() => onSettingChange("lang", "es")}
              >
                Español (traducido)
              </button>
              <button
                type="button"
                aria-pressed={!spanish}
                onClick={() => onSettingChange("lang", "en")}
              >
                Inglés (original)
              </button>
            </div>
          </div>

          <div className="reader-player-field">
            <label htmlFor={`${popoverId}-speed`}>
              <span>Velocidad</span>
              <output htmlFor={`${popoverId}-speed`}>
                {speed.toFixed(2)}×
              </output>
            </label>
            <input
              id={`${popoverId}-speed`}
              type="range"
              min={AUDIOBOOK_MIN_SPEED}
              max={AUDIOBOOK_MAX_SPEED}
              step={0.05}
              value={speed}
              onChange={(e) => setDraftSpeed(Number(e.target.value))}
              onPointerUp={commitSpeed}
              onKeyUp={commitSpeed}
              onBlur={commitSpeed}
            />
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={settings.follow}
            className="reader-player-switch"
            onClick={() => onSettingChange("follow", !settings.follow)}
          >
            <span>Resaltar y seguir el texto</span>
            <i aria-hidden="true" />
          </button>
          <button
            type="button"
            role="switch"
            aria-checked={settings.autoNextChapter}
            className="reader-player-switch"
            onClick={() =>
              onSettingChange("autoNextChapter", !settings.autoNextChapter)
            }
          >
            <span>Pasar al siguiente capítulo</span>
            <i aria-hidden="true" />
          </button>

          <p className="reader-player-note">
            El audio lo genera el servidor de Vokai y se guarda en caché; no
            descargas ningún modelo.
          </p>
        </div>
      )}

      {error && (
        <p className="alert reader-audiobook-error" role="alert">
          {error}
        </p>
      )}
      {showCaption && (
        <p className="reader-audiobook-caption" aria-live="polite">
          {loading && !caption
            ? "Traduciendo al español y generando voz natural…"
            : caption}
        </p>
      )}

      <div className="reader-player-pill">
        <div className="reader-player-controls">
          <button
            type="button"
            className="reader-player-icon"
            aria-label="Párrafo anterior"
            disabled={paragraph <= 0}
            onClick={onPrevious}
          >
            <Icon>
              <path d="M19 20 9 12l10-8z" fill="currentColor" />
              <path d="M5 4v16" />
            </Icon>
          </button>
          <button
            type="button"
            className="reader-player-play"
            aria-label={
              loading ? "Preparando voz" : playing ? "Pausar" : "Reproducir"
            }
            aria-busy={loading}
            onClick={onToggle}
          >
            {loading ? (
              <span className="reader-player-spinner" aria-hidden="true" />
            ) : playing ? (
              <Icon>
                <path d="M8 5v14M16 5v14" strokeWidth="3" />
              </Icon>
            ) : (
              <Icon>
                <path d="M7 4.5v15l12-7.5z" fill="currentColor" />
              </Icon>
            )}
          </button>
          <button
            type="button"
            className="reader-player-icon"
            aria-label="Párrafo siguiente"
            disabled={paragraph >= paragraphCount - 1}
            onClick={onNext}
          >
            <Icon>
              <path d="m5 4 10 8-10 8z" fill="currentColor" />
              <path d="M19 4v16" />
            </Icon>
          </button>
        </div>

        <div className="reader-player-label">
          <strong>Escuchar este capítulo</strong>
          <small role="status">{status}</small>
        </div>

        <button
          ref={settingsButton}
          type="button"
          className="reader-player-icon"
          aria-label="Ajustes de voz"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? popoverId : undefined}
          onClick={() => setOpen((value) => !value)}
        >
          <Icon>
            <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
            <circle cx="16" cy="7" r="2" />
            <circle cx="8" cy="17" r="2" />
          </Icon>
        </button>
        <button
          type="button"
          className="reader-player-icon"
          aria-label="Cerrar reproductor"
          onClick={onClose}
        >
          <Icon>
            <path d="M6 6l12 12M18 6 6 18" />
          </Icon>
        </button>
      </div>
    </section>
  );
}
