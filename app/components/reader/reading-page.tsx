"use client";

import { useAnnotations } from "../../../src/modules/annotations";
import {
  chapterIntroCount,
  chapterHeading,
} from "../../../src/modules/chapter-intro/policy";
import { ReaderOverlays } from "./page/reader-overlays";
import { useCallback, useRef, useState } from "react";
import type { DeckSummary } from "../../../src/domain/decks";
import {
  readerThemeKind,
  resolveReaderTheme,
} from "../../../src/domain/reader-settings";
import {
  readingNovelTitle,
  type ReadingLocation,
  type ReadingView,
} from "../../../src/domain/reading";
import { useReaderAudiobook } from "./audio/reader-audiobook";
import { useReaderLookup } from "./lookup/use-reader-lookup";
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
import { useChapterTranslation } from "./page/use-chapter-translation";
import { usePrefersDark, useReaderSettings } from "./shell/reader-hooks";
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
  const [settings, setSettings] = useReaderSettings();
  const prefersDark = usePrefersDark();
  const [focus, setFocus] = useState(false);
  const exitFocus = useCallback(() => setFocus(false), []);
  const enterFocus = () => {
    setFocus(true);
    setShowWords(false);
  };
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
  const { panel, selection, actions, target, setNotice } = lookup;
  const book = useAnnotations(endpoint, chapter, paragraphs, () => {
    selection.clearSelection();
    panel.close();
  });
  const first = chapterIntroCount(paragraphs);
  const title = chapterHeading(
    reading.chapter?.title || reading.title,
    chapter,
  );
  const { terms, bySense, saved, known } = lookup.terms;
  const position = useReadingPosition({
    article,
    reading,
    chapter,
    passage,
    endpoint,
  });
  const chapterTranslation = useChapterTranslation({
    endpoint,
    chapter,
    first,
    paragraphCount: paragraphs.length,
    visibleParagraph: position.visibleParagraph,
  });
  // One agent turn at a time: the chapter translation owns it while on.
  const translated = useTranslationPrefetch({
    enabled: settings.upcomingTranslations && !chapterTranslation.active,
    endpoint,
    chapter,
    paragraph: Math.max(first, position.visibleParagraph),
    foreground: panel.foregroundRef,
  });
  const { chapterProgress } = position;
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
    readingId: reading.id,
    endpoint,
    chapter,
    paragraphCount: paragraphs.length,
    firstParagraph: first,
    visibleParagraph: position.visibleParagraph,
    articleRef: article,
    readingTitle: reading.title,
    chapterTitle: title,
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
      onEnterFocus={enterFocus}
      onExitFocus={exitFocus}
      translation={chapterTranslation}
      onTranslate={chapterTranslation.toggle}
      theme={theme}
      tone={readerThemeKind(theme)}
      style={readerStyle(settings)}
      lookupOpen={Boolean(panel.panel || book.sheet || selection.chip)}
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
      chapterTitle={title}
      overlays={
        <ReaderOverlays
          book={book}
          lookup={lookup}
          audiobook={audiobook}
          paragraphCount={paragraphs.length}
          showAudioBar={showAudioBar}
          setShowAudioBar={setShowAudioBar}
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
            annotationCount={book.items.length}
            onAnnotations={() => book.open()}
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
            onFocus={enterFocus}
          />
          {showDetails && (
            <ReadingDetails reading={reading} endpoint={endpoint} />
          )}
          <TocBanner navigation={navigation} />
          <ReaderProse
            first={first}
            book={book}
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
            figures={(at) => (
              <ChapterFigures
                reading={reading}
                at={at}
                count={paragraphs.length}
              />
            )}
            selection={selection}
            translation={chapterTranslation}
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
