"use client";

import { type RefObject } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Headphones,
  House,
  Languages,
  List,
  Maximize,
  Type,
} from "lucide-react";
import { ICON } from "./reader-chrome";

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
  translation,
  onTranslate,
  onFullscreen,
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
  translation: { active: boolean; busy: boolean; status?: string };
  onTranslate: () => void;
  onFullscreen: () => void;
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
            <ChevronLeft {...ICON} />
          </button>
          <button
            type="button"
            className="reader-bar-button"
            aria-label="Volver a Lecturas"
            title="Volver a Lecturas"
            onClick={onHome}
          >
            <House {...ICON} />
          </button>
          <p className="reader-bar-title">
            <small role={translation.status ? "status" : undefined}>
              {translation.status ?? novelTitle}
            </small>
            <strong>{chapterTitle}</strong>
          </p>
        </div>
        <div className="reader-bar-group reader-bar-end">
          <button
            type="button"
            className="reader-bar-button"
            aria-label={
              translation.active
                ? "Volver al texto en inglés"
                : "Traducir capítulo al español"
            }
            title={
              translation.active ? "Volver al inglés" : "Traducir capítulo"
            }
            aria-pressed={translation.active}
            aria-busy={translation.busy}
            onClick={onTranslate}
          >
            <Languages {...ICON} />
          </button>
          <button
            type="button"
            className="reader-bar-button"
            aria-label="Audiolibro"
            title="Audiolibro"
            aria-pressed={audioOpen}
            onClick={onAudio}
          >
            <Headphones {...ICON} />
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
            <List {...ICON} />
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
            <Type {...ICON} />
          </button>
          <button
            type="button"
            className="reader-bar-button"
            aria-label="Pantalla completa"
            title="Pantalla completa"
            onClick={onFullscreen}
          >
            <Maximize {...ICON} />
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
            <ChevronRight {...ICON} />
          </button>
        </div>
      </div>
    </nav>
  );
}
