"use client";

import {
  readingNovelTitle,
  type ReadingSummary,
} from "../../../../src/domain/reading";
import { formatDay } from "../../ui/format-date";
import { NovelCover } from "./novel-cover";

function progressLabel(reading: ReadingSummary) {
  if (reading.metadata) {
    return `${Math.round(reading.position.fraction * 100)} % leído · ${reading.saved} selecciones`;
  }
  return reading.error ? "Importación no disponible" : "Importación en curso";
}

export function ReadingList({
  items,
  onOpen,
}: {
  items: ReadingSummary[];
  onOpen: (id: string) => void;
}) {
  return (
    <ul className="reading-list">
      {items.map((reading, index) => {
        const title = readingNovelTitle(reading);
        return (
          <li key={reading.id}>
            <button
              type="button"
              className="reading-list-button reading-book"
              onClick={() => onOpen(reading.id)}
            >
              <NovelCover
                readingId={reading.id}
                novel={reading.metadata?.novel}
                title={title}
                palette={index}
              />
              <span className="reading-book-info">
                <strong className="reading-book-title">{title}</strong>
                {reading.chapterTitle && reading.chapterTitle !== title && (
                  <small className="reading-book-chapter">
                    Continúas en {reading.chapterTitle}
                  </small>
                )}
                <small>
                  {reading.author ? `${reading.author} · ` : ""}
                  {progressLabel(reading)}
                </small>
                {reading.metadata && (
                  <progress
                    max={1}
                    value={reading.position.fraction}
                    aria-label="Progreso de lectura"
                  />
                )}
                {reading.deckId && <small>Mazo asociado</small>}
                {reading.lastReadAt && (
                  <small>Leída el {formatDay(reading.lastReadAt)}</small>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
