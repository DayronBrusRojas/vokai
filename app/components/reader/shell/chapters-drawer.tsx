"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowDown, Search, X } from "lucide-react";
import type {
  ReadingChapterOutline,
  ReadingNovel,
} from "../../../../src/domain/reading";
import { NovelCover } from "../library/novel-cover";
import { useDialogFocus } from "./reader-hooks";
import { ICON } from "./reader-chrome";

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
            <X {...ICON} />
          </button>
        </header>
        <label className="reader-drawer-search">
          <Search {...ICON} />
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
                        <ArrowDown
                          className="inline-icon"
                          size="1em"
                          aria-hidden
                        />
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
