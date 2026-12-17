"use client";

import { useState } from "react";
import type { DeckSummary } from "../../../src/domain/decks";
import type { ReadingLocation } from "../../../src/domain/reading";
import {
  ReadingImportForm,
  type ReadingMode,
} from "./library/reading-import-form";
import { ReadingList } from "./library/reading-list";
import { useReadingList } from "./library/reading-statistics";
import { useReadingView } from "./library/use-reading-view";
import { readingStages } from "./reading-api";
import { ReadingPage } from "./reading-page";

export function ReadingWorkspace({
  urlEnabled,
  initialImport,
  initialReading,
  initialPassage,
  decks,
  onDeck,
}: {
  urlEnabled: boolean;
  initialImport?: boolean;
  initialReading?: string;
  initialPassage?: ReadingLocation;
  decks: DeckSummary[];
  onDeck: (id: string) => void;
}) {
  const [url, setUrl] = useState("");
  const [importing, setImporting] = useState(Boolean(initialImport));
  const [mode, setMode] = useState<ReadingMode>(urlEnabled ? "url" : "text");
  const [id, setId] = useState(initialReading ?? "");
  const [chapter, setChapter] = useState(initialPassage?.chapter);
  const [passage, setPassage] = useState(initialPassage);
  const [autoPlayAudio, setAutoPlayAudio] = useState(false);
  const library = useReadingList(id);
  const { view, setView, error, setError, chapterBusy, reload } =
    useReadingView(id, chapter);

  function open(reading: string) {
    setPassage(undefined);
    setChapter(undefined);
    setView(undefined);
    setId(reading);
    setError("");
    setImporting(false);
  }

  function reimport(nextMode: ReadingMode, nextUrl?: string) {
    if (nextUrl) setUrl(nextUrl);
    setId("");
    setError("");
    setImporting(true);
    setMode(nextMode);
  }

  if (id && view?.chapter && view.chapter.loaded !== false) {
    const current = chapter ?? view.position.chapter;
    return (
      <ReadingPage
        key={`${id}:${current}:${view.chapters.length}`}
        reading={view}
        chapter={current}
        decks={decks}
        passage={passage}
        autoPlayAudio={autoPlayAudio}
        onAutoPlayHandled={() => setAutoPlayAudio(false)}
        onChapter={(number, location, keepAudio = false) => {
          setAutoPlayAudio(keepAudio);
          setPassage(location);
          setView(undefined);
          setChapter(number);
          window.scrollTo(0, 0);
        }}
        onRefresh={reload}
        onBack={() => {
          setAutoPlayAudio(false);
          setId("");
          setView(undefined);
          setImporting(false);
        }}
        onDeck={onDeck}
      />
    );
  }

  if (id) {
    const failure = error || view?.error;
    return (
      <section className="reading-library">
        <button
          className="secondary"
          onClick={() => {
            setId("");
            setError("");
          }}
        >
          Volver a lecturas
        </button>
        <h1>
          {chapterBusy
            ? "Descargando capítulo…"
            : view?.title || "Preparando la lectura"}
        </h1>
        {failure ? (
          <>
            <p className="alert" role="alert">
              {failure}
            </p>
            <button className="primary" onClick={() => reimport("text")}>
              Pegar el texto
            </button>
            {view?.sourceUrl && urlEnabled && (
              <button
                type="button"
                className="secondary"
                onClick={() => reimport("url", view.sourceUrl ?? undefined)}
              >
                Revisar enlace
              </button>
            )}
          </>
        ) : (
          <>
            <p role="status">
              {view?.stage ? readingStages[view.stage] : "Abriendo la lectura…"}
            </p>
            <progress aria-label="Progreso de la importación" />
          </>
        )}
      </section>
    );
  }

  return (
    <section className="reading-library">
      <header className="reading-library-head">
        <h1>Lecturas</h1>
        {!importing && (
          <button className="primary" onClick={() => setImporting(true)}>
            Importar lectura
          </button>
        )}
      </header>
      {importing && (
        <ReadingImportForm
          urlEnabled={urlEnabled}
          mode={mode}
          onMode={setMode}
          url={url}
          onUrl={setUrl}
          onOpen={open}
          onClose={() => setImporting(false)}
        />
      )}
      {library.error && (
        <p className="alert" role="alert">
          {library.error}
        </p>
      )}
      {library.items?.length ? (
        <ReadingList items={library.items} onOpen={open} />
      ) : (
        !importing && (
          <p className="muted">
            {library.items ? "Aún no hay lecturas." : "Cargando lecturas…"}
          </p>
        )
      )}
    </section>
  );
}
