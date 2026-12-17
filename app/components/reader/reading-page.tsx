"use client";

import { useRef, useState } from "react";
import type { DeckSummary } from "../../../src/domain/decks";
import {
  defaultReaderSettings,
  parseReaderSettings,
  readerThemeKind,
  resolveReaderTheme,
  type ReaderSettings,
} from "../../../src/domain/reader-settings";
import {
  readingNovelTitle,
  type ReadingLocation,
  type ReadingView,
} from "../../../src/domain/reading";
import { useStoredState } from "../ui/use-stored-state";
import { AudiobookBar } from "./audio/audiobook-bar";
import { useReaderAudiobook } from "./audio/reader-audiobook";
import { ReaderLookupPanel } from "./lookup/reader-lookup-panel";
import { useReaderLookup } from "./lookup/use-reader-lookup";
import { SelectionChipBar } from "./selection/selection-chip";
import {
  ChapterActions,
  ChapterFigures,
  TocBanner,
} from "./page/chapter-parts";
import { ReaderChapterHead } from "./page/reader-chapter-head";
import {
  ReaderProgressBar,
  ReaderVeil,
  readerStyle,
} from "./shell/reader-frame";
import { ReaderProse } from "./page/reader-prose";
import { ReaderShell } from "./shell/reader-shell";
import { ReadingDetails } from "./page/reading-details";
import {
  useChapterNavigation,
  type ChapterChange,
} from "./page/use-chapter-navigation";
import { useReadingPosition } from "./page/use-reading-position";
import { useTranslationPrefetch } from "./page/use-translation-prefetch";
import { usePrefersDark } from "./shell/reader-hooks";
import {
  VocabularyPanel,
  vocabularyTarget,
} from "./vocabulary/vocabulary-panel";

export function ReadingPage({
  reading,
  chapter,
  decks,
  onChapter,
  onRefresh,
  onBack,
  onDeck,
  passage,
  autoPlayAudio,
  onAutoPlayHandled,
}: {
  reading: ReadingView;
  chapter: number;
  decks: DeckSummary[];
  onChapter: ChapterChange;
  onRefresh: () => void;
  onBack: () => void;
  onDeck: (id: string) => void;
  passage?: ReadingLocation;
  autoPlayAudio?: boolean;
  onAutoPlayHandled?: () => void;
}) {
  const [settings, setSettings] = useStoredState<ReaderSettings>(
    "vokai-reader-settings",
    defaultReaderSettings,
    parseReaderSettings,
  );
  const prefersDark = usePrefersDark();
  const [focus, setFocus] = useState(false);
  const [showWords, setShowWords] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [showAudioBar, setShowAudioBar] = useState(Boolean(autoPlayAudio));
  const article = useRef<HTMLElement>(null);
  const endpoint = `/api/readings/${reading.id}`;
  const vocabulary = `${endpoint}/vocabulary`;
  const paragraphs = reading.chapter!.paragraphs;

  const lookup = useReaderLookup({
    reading,
    chapter,
    article,
    vocabulary,
    wordsOpen: showWords,
    onDeck,
    onChapter,
  });
  const { panel, words, selection, actions, target, setNotice } = lookup;
  const { terms, bySense, saved, known } = lookup.terms;
  const position = useReadingPosition({
    article,
    reading,
    chapter,
    passage,
    endpoint,
  });
  const translated = useTranslationPrefetch({
    enabled: settings.upcomingTranslations,
    endpoint,
    chapter,
    paragraph: position.visibleParagraph,
    foreground: panel.foregroundRef,
  });
  const chapterProgress = Math.max(
    0,
    Math.min(
      1,
      (position.progress * position.total - position.before) /
        Math.max(1, paragraphs.length),
    ),
  );
  const navigation = useChapterNavigation({
    reading,
    chapter,
    endpoint,
    chapterProgress,
    onChapter,
    onRefresh,
    beforeLeave: panel.close,
    setNotice,
  });
  const audiobook = useReaderAudiobook({
    endpoint,
    chapter,
    paragraphCount: paragraphs.length,
    visibleParagraph: position.visibleParagraph,
    articleRef: article,
    readingTitle: reading.title,
    chapterTitle: reading.chapter?.title,
    hasNextChapter: navigation.hasNext,
    onNextChapter: () => void navigation.goNext(true),
    autoPlay: autoPlayAudio,
    onAutoPlayHandled,
    showPlayer: showAudioBar,
    setShowPlayer: setShowAudioBar,
  });

  const destination = vocabularyTarget(reading, decks, saved, target);
  const active = panel.panel?.term;
  const activeSense = active && bySense.get(active.senseKey ?? active.id);
  const theme = resolveReaderTheme(settings.theme, prefersDark);

  return (
    <ReaderShell
      reading={reading}
      chapter={chapter}
      settings={settings}
      setSettings={setSettings}
      focus={focus}
      onExitFocus={() => setFocus(false)}
      theme={theme}
      tone={readerThemeKind(theme)}
      style={readerStyle(settings)}
      lookupOpen={Boolean(panel.panel)}
      navigation={navigation}
      audioOpen={showAudioBar}
      onAudio={(open) => {
        if (!open) audiobook.stop();
        setShowAudioBar(open);
      }}
      onBack={onBack}
      onPrevious={() => {
        panel.close();
        onChapter(chapter - 1);
      }}
      novelTitle={readingNovelTitle(reading)}
      chapterTitle={reading.chapter?.title || reading.title}
      overlays={
        <>
          {lookup.notice && (
            <p className="reader-notice" role="status">
              {lookup.notice}
            </p>
          )}
          {!panel.panel && <SelectionChipBar selection={selection} />}
          <ReaderLookupPanel
            panel={panel.panel}
            cardRef={panel.cardRef}
            headingRef={panel.headingRef}
            onClose={panel.close}
            words={words}
            selection={selection}
            actions={actions}
            destination={{
              readingTitle: reading.title,
              target,
              targetName: destination.name,
              includedIn: activeSense?.deckIds ?? active?.deckIds ?? [],
              isSaved:
                active?.status === "saved" || active?.status === "learning",
              onOpenDeck: onDeck,
              onOpenWords: () => {
                panel.close();
                setShowWords(true);
              },
            }}
          />
          {showAudioBar && (
            <AudiobookBar
              audiobook={audiobook}
              paragraphCount={paragraphs.length}
              onClose={() => setShowAudioBar(false)}
            />
          )}
        </>
      }
    >
      <ReaderVeil settings={settings} />
      {settings.progressBar && (
        <ReaderProgressBar
          value={chapterProgress}
          chapters={reading.chapters.length}
        />
      )}
      <div className="reader-layout">
        <section
          className="reader-page"
          aria-label="Texto original en inglés"
          ref={article}
        >
          <ReaderChapterHead
            reading={reading}
            chapter={chapter}
            chapterProgress={chapterProgress}
            progress={position.progress}
            translated={settings.upcomingTranslations ? translated : undefined}
            focus={focus}
            savedCount={saved.length}
            showWords={showWords}
            showDetails={showDetails}
            onToggleWords={() => setShowWords(!showWords)}
            onToggleDetails={() => setShowDetails(!showDetails)}
            onFocus={() => {
              setFocus(true);
              setShowWords(false);
            }}
          />
          {showDetails && (
            <ReadingDetails reading={reading} endpoint={endpoint} />
          )}
          <TocBanner navigation={navigation} />
          <ReaderProse
            paragraphs={paragraphs}
            termsByParagraph={Map.groupBy(
              terms.filter((term) => term.chapter === chapter),
              (term) => term.paragraph,
            )}
            highlights={settings.highlights}
            panel={panel.panel}
            speakingParagraph={
              showAudioBar && audiobook.settings.follow
                ? (audiobook.paragraph ?? undefined)
                : undefined
            }
            contextual={selection.contextual}
            figures={(at) => (
              <ChapterFigures
                reading={reading}
                at={at}
                count={paragraphs.length}
              />
            )}
            onSelect={selection.select}
            onPointerDown={(type) => {
              selection.setPointerType(type);
            }}
            onPointerUp={selection.finishMouseSelection}
          />
          <ChapterActions
            chapter={chapter}
            navigation={navigation}
            onPrevious={() => onChapter(chapter - 1)}
          />
        </section>
        {showWords && (
          <VocabularyPanel
            reading={reading}
            decks={decks}
            saved={saved}
            known={known}
            target={{ ...destination, onChange: lookup.setTarget }}
            actions={actions}
            onOpenPassage={lookup.openPassage}
            onDeck={onDeck}
            onClose={() => setShowWords(false)}
          />
        )}
      </div>
    </ReaderShell>
  );
}
