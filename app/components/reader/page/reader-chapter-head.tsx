"use client";

import {
  readingNovelTitle,
  type ReadingView,
} from "../../../../src/domain/reading";
import {
  chapterHeading,
  chapterSubtitle,
  isChapterIntroNoise,
} from "../../../../src/modules/chapter-intro/policy";
import { NovelCover } from "../library/novel-cover";

const percent = (value: number) => Math.round(value * 100);

function chapterMeta({
  reading,
  chapter,
  chapterProgress,
  progress,
  translated,
}: {
  reading: ReadingView;
  chapter: number;
  chapterProgress: number;
  progress: number;
  translated?: { prepared: number; total: number };
}) {
  const many = reading.chapters.length > 1;
  return [
    reading.author ? `${reading.author} · ` : "",
    many ? `Capítulo ${chapter + 1} de ${reading.chapters.length} · ` : "",
    `${percent(chapterProgress)} % del capítulo`,
    many ? ` · ${percent(progress)} % del libro` : "",
    translated && translated.total > 0
      ? ` · Traducción ${Math.min(100, percent(translated.prepared / translated.total))} %`
      : "",
  ].join("");
}

export function ReaderChapterHead({
  reading,
  chapter,
  chapterProgress,
  progress,
  translated,
  focus,
  savedCount,
  showWords,
  showDetails,
  onAnnotations,
  annotationCount,
  onToggleWords,
  onToggleDetails,
  onFocus,
}: {
  reading: ReadingView;
  chapter: number;
  chapterProgress: number;
  progress: number;
  translated?: { prepared: number; total: number };
  focus: boolean;
  savedCount: number;
  showWords: boolean;
  showDetails: boolean;
  annotationCount: number;
  onAnnotations: () => void;
  onToggleWords: () => void;
  onToggleDetails: () => void;
  onFocus: () => void;
}) {
  const novel = reading.metadata?.novel;
  const novelTitle = readingNovelTitle(reading);
  const chapterTitle = chapterHeading(
    reading.chapter?.title || reading.title,
    chapter,
  );
  const subtitle = chapterSubtitle(
    reading.chapter?.paragraphs ?? [],
    chapterTitle,
    reading.chapter?.subtitle,
  );
  return (
    <header className="reader-chapter-head">
      {novelTitle !== chapterTitle && !isChapterIntroNoise(novelTitle) && (
        <p className="reader-novel-line">
          {novel?.cover && (
            <NovelCover
              readingId={reading.id}
              novel={novel}
              title={novelTitle}
              className="reader-head-cover"
            />
          )}
          <span>{novelTitle}</span>
        </p>
      )}
      <h1>{chapterTitle}</h1>
      {subtitle && !isChapterIntroNoise(subtitle) && (
        <p className="reader-subtitle">{subtitle}</p>
      )}
      <p className="reader-chapter-meta">
        {chapterMeta({
          reading,
          chapter,
          chapterProgress,
          progress,
          translated,
        })}
      </p>
      {!focus && (
        <div className="reader-quick">
          <button
            type="button"
            aria-expanded={showWords}
            onClick={onToggleWords}
          >
            Mi vocabulario{savedCount ? ` · ${savedCount}` : ""}
          </button>
          <button
            type="button"
            aria-expanded={showDetails}
            onClick={onToggleDetails}
          >
            Datos de la lectura
          </button>
          {annotationCount > 0 && (
            <button type="button" onClick={onAnnotations}>
              Anotaciones · {annotationCount}
            </button>
          )}
          <button type="button" aria-pressed={focus} onClick={onFocus}>
            Concentración
          </button>
        </div>
      )}
    </header>
  );
}
