"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import type { ReadingView } from "../../../../src/domain/reading";
import { ReadingFigure } from "../reader-figure";
import type { ChapterNavigation } from "./use-chapter-navigation";

/** Illustrations anchored before paragraph `at` (or after the last one). */
export function ChapterFigures({
  reading,
  at,
  count,
}: {
  reading: ReadingView;
  at: number;
  count: number;
}) {
  // Out-of-range anchors are clamped so a figure is never dropped silently.
  const anchored = (reading.chapter?.illustrations ?? []).filter(
    (item) => Math.min(Math.max(0, Math.trunc(item.paragraph)), count) === at,
  );
  return anchored.map((item, index) => (
    <ReadingFigure
      key={`figure-${at}-${item.assetKey}-${index}`}
      readingId={reading.id}
      illustration={item}
    />
  ));
}

export function ChapterActions({
  chapter,
  navigation,
  onPrevious,
}: {
  chapter: number;
  navigation: ChapterNavigation;
  onPrevious: () => void;
}) {
  return (
    <div className="learning-actions reader-chapter-actions">
      {chapter > 0 && (
        <button
          className="secondary"
          disabled={navigation.loadingNext}
          onClick={onPrevious}
        >
          <ArrowLeft className="inline-icon" size="1em" aria-hidden /> Capítulo
          anterior
        </button>
      )}
      {navigation.hasNext && (
        <button
          className="primary"
          disabled={navigation.loadingNext}
          onClick={() => void navigation.goNext()}
        >
          {navigation.loadingNext ? (
            "Cargando siguiente capítulo…"
          ) : (
            <>
              {navigation.nextNeedsDownload
                ? "Descargar y leer siguiente capítulo"
                : "Capítulo siguiente"}{" "}
              <ArrowRight className="inline-icon" size="1em" aria-hidden />
            </>
          )}
        </button>
      )}
    </div>
  );
}

/** Offers to index every chapter when only one was imported. */
export function TocBanner({ navigation }: { navigation: ChapterNavigation }) {
  if (!navigation.canDiscoverToc) return null;
  return (
    <div className="reader-series-banner">
      <button
        type="button"
        className="secondary compact"
        disabled={navigation.discovering}
        onClick={() => void navigation.discoverToc()}
      >
        {navigation.discovering
          ? "Buscando capítulos…"
          : "Descubrir todos los capítulos del índice"}
      </button>
    </div>
  );
}
