"use client";

import {
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type SetStateAction,
} from "react";
import {
  defaultReaderSettings,
  type ReaderSettings,
} from "../../../../src/domain/reader-settings";
import type { ReadingView } from "../../../../src/domain/reading";
import { ChaptersDrawer } from "./chapters-drawer";
import { ReaderBottomBar } from "./reader-bottom-bar";
import { useAutoScroll, useWakeLock, useWakeLockSupport } from "./reader-hooks";
import { ReaderSettingsPopover } from "./reader-settings-popover";
import { useFullscreen } from "./use-fullscreen";
import { Minimize } from "lucide-react";
import type { ChapterNavigation } from "../page/use-chapter-navigation";

interface ReaderShellProps {
  reading: ReadingView;
  chapter: number;
  settings: ReaderSettings;
  setSettings: (update: SetStateAction<ReaderSettings>) => void;
  focus: boolean;
  onEnterFocus: () => void;
  onExitFocus: () => void;
  translation: { active: boolean; busy: boolean; status?: string };
  onTranslate: () => void;
  theme: string;
  tone: string;
  style: CSSProperties;
  lookupOpen: boolean;
  navigation: ChapterNavigation;
  audioOpen: boolean;
  onAudio: (open: boolean) => void;
  onBack: () => void;
  onPrevious: () => void;
  novelTitle: string;
  chapterTitle: string;
  overlays: ReactNode;
  children: ReactNode;
}

/**
 * Reader chrome around the page: bottom bar, chapter index, appearance
 * settings, focus mode, wake lock and auto scroll.
 */
export function ReaderShell(props: ReaderShellProps) {
  const { settings, setSettings, focus, navigation } = props;
  const root = useRef<HTMLDivElement>(null);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const wakeLockSupported = useWakeLockSupport();
  const [showSettings, setShowSettings] = useState(false);
  const [showChapters, setShowChapters] = useState(false);
  const [autoScroll, setAutoScroll] = useState(false);
  const [wasFocused, setWasFocused] = useState(focus);
  const fullscreen = useFullscreen(props.onExitFocus);
  if (focus !== wasFocused) {
    // Entering focus mode closes the floating panels.
    setWasFocused(focus);
    if (focus) {
      setShowSettings(false);
      setShowChapters(false);
    }
  }

  useWakeLock(settings.wakeLock && wakeLockSupported);
  useAutoScroll({
    enabled: autoScroll,
    speed: settings.autoScrollSpeed,
    paused: showChapters || showSettings || props.lookupOpen,
    onEnd: () => setAutoScroll(false),
  });

  /** Theme changes apply at once instead of animating every color. */
  function withoutTransition() {
    const node = root.current;
    if (!node) return;
    node.classList.add("reader-no-transition");
    void node.offsetHeight;
    requestAnimationFrame(() => node.classList.remove("reader-no-transition"));
  }

  function change<K extends keyof ReaderSettings>(
    key: K,
    value: ReaderSettings[K],
  ) {
    if (key === "theme") withoutTransition();
    setSettings((current) => ({ ...current, [key]: value }));
  }

  return (
    <div
      ref={root}
      className={`reader${focus ? " reader-focus" : ""}`}
      data-reader-theme={props.theme}
      data-reader-tone={props.tone}
      style={props.style}
    >
      {props.children}
      {props.overlays}
      {focus ? (
        <button
          type="button"
          className="reader-focus-exit"
          onClick={() => {
            fullscreen.exit();
            props.onExitFocus();
          }}
        >
          {fullscreen.active ? (
            <>
              <Minimize size={16} aria-hidden="true" />
              Salir de pantalla completa
            </>
          ) : (
            "Salir de concentración"
          )}
        </button>
      ) : (
        <ReaderBottomBar
          novelTitle={props.novelTitle}
          chapterTitle={props.chapterTitle}
          canPrev={props.chapter > 0}
          canNext={navigation.hasNext}
          nextBusy={navigation.loadingNext}
          audioOpen={props.audioOpen}
          drawerOpen={showChapters}
          settingsOpen={showSettings}
          settingsButton={settingsButton}
          translation={props.translation}
          onTranslate={props.onTranslate}
          onFullscreen={() => {
            props.onEnterFocus();
            fullscreen.enter();
          }}
          onPrev={props.onPrevious}
          onNext={() => void navigation.goNext()}
          onHome={props.onBack}
          onAudio={() => {
            if (!props.audioOpen) {
              setShowSettings(false);
              setShowChapters(false);
            }
            props.onAudio(!props.audioOpen);
          }}
          onChapters={() => {
            setShowSettings(false);
            setShowChapters(true);
          }}
          onSettings={() => {
            setShowChapters(false);
            setShowSettings(!showSettings);
          }}
        />
      )}
      {showChapters && (
        <ChaptersDrawer
          readingId={props.reading.id}
          novel={props.reading.metadata?.novel}
          novelTitle={props.novelTitle}
          chapters={props.reading.chapters}
          current={props.chapter}
          onClose={() => setShowChapters(false)}
          onSelect={(index) => {
            setShowChapters(false);
            navigation.goTo(index);
          }}
        />
      )}
      {showSettings && (
        <ReaderSettingsPopover
          settings={settings}
          wakeLockSupported={wakeLockSupported}
          autoScroll={autoScroll}
          onAutoScroll={setAutoScroll}
          onChange={change}
          onReset={() => {
            withoutTransition();
            setSettings(defaultReaderSettings);
          }}
          onClose={() => setShowSettings(false)}
          trigger={settingsButton}
        />
      )}
    </div>
  );
}
