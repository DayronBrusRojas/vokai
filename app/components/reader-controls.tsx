"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react";
import {
  autoScrollPixelsPerSecond,
  lineHeightPixels,
  readerLimits,
  readerSpacings,
  readerThemes,
  spacingPreset,
  type ReaderAlign,
  type ReaderFontFamily,
  type ReaderSettings,
  type ReaderSpacing,
  type ReaderWeight,
  type ReaderWidth,
} from "../../src/domain/reader-settings";
import type {
  ReadingChapterOutline,
  ReadingNovel,
} from "../../src/domain/reading";
import { NovelCover } from "./novel-cover";

export const READER_FONTS: {
  id: ReaderFontFamily;
  label: string;
  css: string;
}[] = [
  { id: "serif", label: "Editorial", css: "var(--font-serif), Georgia, serif" },
  {
    id: "literaria",
    label: "Literaria",
    css: "var(--font-literary), Georgia, serif",
  },
  {
    id: "sans",
    label: "Moderna",
    css: "var(--font-sans), system-ui, sans-serif",
  },
  {
    id: "legible",
    label: "Legible",
    css: "var(--font-legible), system-ui, sans-serif",
  },
  { id: "mono", label: "Mono", css: "var(--font-mono), monospace" },
];

/* ---------- icons ---------- */

type IconProps = { children: ReactNode };
function Icon({ children }: IconProps) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}
const ChevronLeft = () => (
  <Icon>
    <path d="m15 5-7 7 7 7" />
  </Icon>
);
const ChevronRight = () => (
  <Icon>
    <path d="m9 5 7 7-7 7" />
  </Icon>
);
const HomeIcon = () => (
  <Icon>
    <path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1v-8.5Z" />
  </Icon>
);
const HeadphonesIcon = () => (
  <Icon>
    <path d="M4 15v-3a8 8 0 0 1 16 0v3" />
    <path d="M4 15.5A1.5 1.5 0 0 1 5.5 14H7v6H5.5A1.5 1.5 0 0 1 4 18.5v-3Zm16 0a1.5 1.5 0 0 0-1.5-1.5H17v6h1.5a1.5 1.5 0 0 0 1.5-1.5v-3Z" />
  </Icon>
);
const ListIcon = () => (
  <Icon>
    <path d="M9 6h11M9 12h11M9 18h11" />
    <path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01" strokeWidth="2.6" />
  </Icon>
);
const TextIcon = () => (
  <Icon>
    <path d="M5 6V4.5h14V6M12 4.5V20m-3 0h6" />
  </Icon>
);
const CloseIcon = () => (
  <Icon>
    <path d="m6 6 12 12M18 6 6 18" />
  </Icon>
);
const SearchIcon = () => (
  <Icon>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m16 16 4 4" />
  </Icon>
);
const ResetIcon = () => (
  <Icon>
    <path d="M4 12a8 8 0 1 0 2.6-5.9L4 8.5" />
    <path d="M4 4v4.5h4.5" />
  </Icon>
);

/* ---------- hooks ---------- */

function subscribeScheme(callback: () => void) {
  const query = window.matchMedia("(prefers-color-scheme: dark)");
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

/** True when the operating system prefers a dark color scheme. */
export function usePrefersDark() {
  return useSyncExternalStore(
    subscribeScheme,
    () => window.matchMedia("(prefers-color-scheme: dark)").matches,
    () => false,
  );
}

const noopSubscribe = () => () => {};
/** Whether the Screen Wake Lock API exists in this browser. */
export function useWakeLockSupport() {
  return useSyncExternalStore(
    noopSubscribe,
    () => "wakeLock" in navigator,
    () => false,
  );
}

/** Keeps the screen on while `enabled`; the lock is re-acquired on return. */
export function useWakeLock(enabled: boolean) {
  useEffect(() => {
    if (!enabled || !("wakeLock" in navigator)) return;
    let sentinel: WakeLockSentinel | undefined;
    let cancelled = false;
    async function acquire() {
      if (document.visibilityState !== "visible" || sentinel) return;
      try {
        const lock = await navigator.wakeLock.request("screen");
        if (cancelled) {
          void lock.release();
          return;
        }
        sentinel = lock;
        lock.addEventListener("release", () => {
          if (sentinel === lock) sentinel = undefined;
        });
      } catch {
        // Denied (battery saver, no user gesture): reading continues normally.
      }
    }
    const visible = () => void acquire();
    void acquire();
    document.addEventListener("visibilitychange", visible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", visible);
      void sentinel?.release();
    };
  }, [enabled]);
}

/**
 * Smooth auto scroll driven by requestAnimationFrame. It pauses for a moment
 * after any manual interaction and while text is selected or `paused`, and
 * stops itself at the end of the page.
 */
export function useAutoScroll({
  enabled,
  speed,
  paused,
  onEnd,
}: {
  enabled: boolean;
  speed: number;
  paused: boolean;
  onEnd: () => void;
}) {
  const pausedRef = useRef(paused);
  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);
  const onEndRef = useRef(onEnd);
  useEffect(() => {
    onEndRef.current = onEnd;
  }, [onEnd]);
  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    let last = 0;
    let carry = 0;
    let holdUntil = 0;
    const hold = () => {
      holdUntil = performance.now() + 2500;
    };
    const events = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    for (const name of events)
      window.addEventListener(name, hold, { passive: true });
    function tick(now: number) {
      const delta = last ? Math.min(100, now - last) : 0;
      last = now;
      const selecting = Boolean(window.getSelection()?.toString().trim());
      if (
        !pausedRef.current &&
        !selecting &&
        now >= holdUntil &&
        !document.hidden
      ) {
        carry += (autoScrollPixelsPerSecond(speed) * delta) / 1000;
        const step = Math.floor(carry);
        if (step >= 1) {
          carry -= step;
          const before = window.scrollY;
          window.scrollBy({ top: step, behavior: "instant" });
          const atEnd =
            window.scrollY === before ||
            window.scrollY + window.innerHeight >=
              document.documentElement.scrollHeight - 2;
          if (atEnd) {
            onEndRef.current();
            return;
          }
        }
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      for (const name of events) window.removeEventListener(name, hold);
    };
  }, [enabled, speed]);
}

const focusable =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]:not([tabindex="-1"])';

/**
 * Focus management shared by the drawer and the settings sheet: moves focus in,
 * optionally traps Tab, closes on Escape and returns focus to the opener.
 */
function useDialogFocus(
  container: RefObject<HTMLElement | null>,
  {
    onClose,
    trap,
    initial,
  }: {
    onClose: () => void;
    trap: boolean;
    initial?: RefObject<HTMLElement | null>;
  },
) {
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const node = container.current;
    (initial?.current ?? node?.querySelector<HTMLElement>(focusable))?.focus({
      preventScroll: true,
    });
    function keydown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab" || !trap || !node) return;
      const items = [...node.querySelectorAll<HTMLElement>(focusable)].filter(
        (item) => item.offsetParent !== null,
      );
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      } else if (!node.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", keydown, true);
    return () => {
      document.removeEventListener("keydown", keydown, true);
      // Only restore when nothing else took focus (e.g. a click on the page).
      const active = document.activeElement;
      if (opener?.isConnected && (!active || active === document.body))
        opener.focus({ preventScroll: true });
    };
  }, [container, initial, trap]);
}

/* ---------- bottom bar ---------- */

export function ReaderBottomBar({
  novelTitle,
  chapterTitle,
  canPrev,
  canNext,
  nextBusy,
  audioOpen,
  drawerOpen,
  settingsOpen,
  onPrev,
  onNext,
  onHome,
  onAudio,
  onChapters,
  onSettings,
  settingsButton,
}: {
  novelTitle: string;
  chapterTitle: string;
  canPrev: boolean;
  canNext: boolean;
  nextBusy: boolean;
  audioOpen: boolean;
  drawerOpen: boolean;
  settingsOpen: boolean;
  onPrev: () => void;
  onNext: () => void;
  onHome: () => void;
  onAudio: () => void;
  onChapters: () => void;
  onSettings: () => void;
  settingsButton: RefObject<HTMLButtonElement | null>;
}) {
  return (
    <nav className="reader-bar" aria-label="Controles del lector">
      <div className="reader-bar-inner">
        <div className="reader-bar-group reader-bar-start">
          <button
            type="button"
            className="reader-bar-button"
            aria-label="Capítulo anterior"
            title="Capítulo anterior"
            disabled={!canPrev || nextBusy}
            onClick={onPrev}
          >
            <ChevronLeft />
          </button>
          <button
            type="button"
            className="reader-bar-button"
            aria-label="Volver a Lecturas"
            title="Volver a Lecturas"
            onClick={onHome}
          >
            <HomeIcon />
          </button>
          <p className="reader-bar-title">
            <small>{novelTitle}</small>
            <strong>{chapterTitle}</strong>
          </p>
        </div>
        <div className="reader-bar-group reader-bar-end">
          <button
            type="button"
            className="reader-bar-button"
            aria-label="Audiolibro"
            title="Audiolibro"
            aria-pressed={audioOpen}
            onClick={onAudio}
          >
            <HeadphonesIcon />
          </button>
          <button
            type="button"
            className="reader-bar-button"
            aria-label="Capítulos"
            title="Capítulos"
            aria-haspopup="dialog"
            aria-expanded={drawerOpen}
            onClick={onChapters}
          >
            <ListIcon />
          </button>
          <button
            type="button"
            ref={settingsButton}
            className="reader-bar-button"
            aria-label="Ajustes de lectura"
            title="Ajustes de lectura"
            aria-haspopup="dialog"
            aria-expanded={settingsOpen}
            onClick={onSettings}
          >
            <TextIcon />
          </button>
          <button
            type="button"
            className="reader-bar-button"
            aria-label={nextBusy ? "Cargando capítulo…" : "Capítulo siguiente"}
            title="Capítulo siguiente"
            aria-busy={nextBusy}
            disabled={!canNext || nextBusy}
            onClick={onNext}
          >
            <ChevronRight />
          </button>
        </div>
      </div>
    </nav>
  );
}

/* ---------- chapters drawer ---------- */

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase();

/** Chapters whose title, subtitle or number match the query. */
export function filterChapters(
  chapters: ReadingChapterOutline[],
  query: string,
) {
  const q = normalize(query.trim());
  return chapters
    .map((chapter, index) => ({ chapter, index }))
    .filter(({ chapter, index }) => {
      if (!q) return true;
      if (/^\d+$/.test(q) && String(index + 1) === q) return true;
      return [chapter.title, chapter.subtitle ?? ""].some((text) =>
        normalize(text).includes(q),
      );
    });
}

export function ChaptersDrawer({
  readingId,
  novel,
  novelTitle,
  chapters,
  current,
  onSelect,
  onClose,
}: {
  readingId: string;
  novel?: ReadingNovel;
  novelTitle: string;
  chapters: ReadingChapterOutline[];
  current: number;
  onSelect: (index: number) => void;
  onClose: () => void;
}) {
  const panel = useRef<HTMLElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const currentItem = useRef<HTMLButtonElement>(null);
  const [query, setQuery] = useState("");
  const heading = useId();
  const items = useMemo(
    () => filterChapters(chapters, query),
    [chapters, query],
  );
  useDialogFocus(panel, { onClose, trap: true, initial: search });
  useEffect(() => {
    document.documentElement.classList.add("reader-scroll-lock");
    return () =>
      document.documentElement.classList.remove("reader-scroll-lock");
  }, []);
  useEffect(() => {
    currentItem.current?.scrollIntoView({ block: "center" });
  }, []);
  return (
    <div className="reader-overlay" onPointerDown={onClose}>
      <aside
        ref={panel}
        className="reader-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby={heading}
        onPointerDown={(event) => event.stopPropagation()}
      >
        <header className="reader-drawer-head">
          <NovelCover
            readingId={readingId}
            novel={novel}
            title={novelTitle}
            className="reader-drawer-cover"
          />
          <div>
            <h2 id={heading}>Capítulos</h2>
            <p>{novelTitle}</p>
          </div>
          <button
            type="button"
            className="reader-bar-button"
            aria-label="Cerrar capítulos"
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </header>
        <label className="reader-drawer-search">
          <SearchIcon />
          <span className="visually-hidden">Buscar capítulos</span>
          <input
            ref={search}
            type="search"
            placeholder="Buscar capítulos"
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <p className="visually-hidden" role="status">
          {items.length === chapters.length
            ? `${chapters.length} capítulos`
            : `${items.length} de ${chapters.length} capítulos`}
        </p>
        {items.length ? (
          <ul className="reader-drawer-list">
            {items.map(({ chapter, index }) => {
              const active = index === current;
              const offline = chapter.loaded === false;
              return (
                <li key={index}>
                  <button
                    type="button"
                    ref={active ? currentItem : undefined}
                    className="reader-drawer-item"
                    aria-current={active ? "true" : undefined}
                    data-loaded={offline ? "false" : "true"}
                    onClick={() => onSelect(index)}
                  >
                    <span className="reader-drawer-item-text">
                      <strong>
                        {chapter.title || `Capítulo ${index + 1}`}
                      </strong>
                      {chapter.subtitle && <small>{chapter.subtitle}</small>}
                    </span>
                    {offline && (
                      <span
                        className="reader-drawer-offline"
                        title="Se descargará al abrirlo"
                      >
                        <span aria-hidden="true">↓</span>
                        <span className="visually-hidden">
                          Sin descargar todavía
                        </span>
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="reader-drawer-empty">
            Ningún capítulo coincide con «{query}».
          </p>
        )}
      </aside>
    </div>
  );
}

/* ---------- settings ---------- */

function Segmented<T extends string | number>({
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

function Toggle({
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

function Slider({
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
            <ResetIcon />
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
              −
            </button>
            <output aria-live="polite">{settings.font}</output>
            <button
              type="button"
              aria-label="Aumentar tamaño de letra"
              disabled={settings.font >= readerLimits.font.max}
              onClick={() => onChange("font", settings.font + 1)}
            >
              +
            </button>
          </div>
        </div>

        <div className="reader-set-row">
          <label className="reader-set-label" htmlFor={`${title}-font`}>
            Fuente
          </label>
          <select
            id={`${title}-font`}
            className="reader-select"
            value={settings.fontFamily}
            style={{
              fontFamily: READER_FONTS.find(
                (font) => font.id === settings.fontFamily,
              )?.css,
            }}
            onChange={(event) =>
              onChange("fontFamily", event.target.value as ReaderFontFamily)
            }
          >
            {READER_FONTS.map((font) => (
              <option key={font.id} value={font.id}>
                {font.label}
              </option>
            ))}
          </select>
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
      </section>
    </>
  );
}
