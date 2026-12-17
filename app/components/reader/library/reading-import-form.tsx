"use client";

import { useState, type FormEvent } from "react";
import { maxReadingCharacters } from "../../../../src/domain/reading";
import { api, messageOf } from "../reading-api";
import { ReadingFilePicker } from "./reading-file-picker";

export type ReadingMode = "url" | "text" | "file";

const MODE_LABELS: Record<ReadingMode, string> = {
  url: "Página web",
  text: "Texto pegado",
  file: "Archivo",
};

function SourceFields({
  mode,
  url,
  busy,
  onUrl,
  onFileChange,
}: {
  mode: ReadingMode;
  url: string;
  busy: boolean;
  onUrl: (url: string) => void;
  onFileChange: () => void;
}) {
  if (mode === "url") {
    return (
      <label>
        Enlace de la novela o capítulo
        <input
          name="url"
          type="url"
          placeholder="https://… (índice de capítulos o cualquier capítulo)"
          value={url}
          onChange={(event) => onUrl(event.target.value)}
          required
        />
      </label>
    );
  }
  if (mode === "text") {
    return (
      <>
        <label>
          Título
          <input name="title" maxLength={200} required />
        </label>
        <label>
          Texto original
          <textarea
            name="text"
            rows={7}
            minLength={20}
            maxLength={maxReadingCharacters}
            required
          />
        </label>
      </>
    );
  }
  return (
    <>
      <ReadingFilePicker disabled={busy} onSelectionChange={onFileChange} />
      <details className="reader-import-title">
        <summary>Cambiar título</summary>
        <label>
          Título opcional
          <input name="title" maxLength={200} />
        </label>
      </details>
    </>
  );
}

export function ReadingImportForm({
  urlEnabled,
  mode,
  onMode,
  url,
  onUrl,
  onOpen,
  onClose,
}: {
  urlEnabled: boolean;
  mode: ReadingMode;
  onMode: (mode: ReadingMode) => void;
  url: string;
  onUrl: (url: string) => void;
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [duplicate, setDuplicate] = useState<string>();
  const modes: ReadingMode[] = urlEnabled
    ? ["url", "text", "file"]
    : ["text", "file"];
  const clearStatus = () => {
    setDuplicate(undefined);
    setError("");
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    if (submitter?.getAttribute("value") === "copy") data.set("copy", "yes");
    if (mode === "file" && !(data.get("file") as File | null)?.size) {
      setError("Elige un archivo para importar.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await api<{ id: string; duplicate?: boolean }>(
        "/api/readings",
        mode === "file"
          ? data
          : {
              kind: mode,
              url: data.get("url"),
              title: data.get("title"),
              text: data.get("text"),
            },
      );
      if (result.duplicate) setDuplicate(result.id);
      else onOpen(result.id);
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="panel form reader-import" onSubmit={submit}>
      <h2>Importar lectura</h2>
      <div
        className="segmented source-segment"
        role="group"
        aria-label="Formato de importación"
      >
        {modes.map((option) => (
          <button
            type="button"
            className={mode === option ? "seg-btn active" : "seg-btn"}
            disabled={busy}
            aria-pressed={mode === option}
            key={option}
            onClick={() => {
              onMode(option);
              clearStatus();
            }}
          >
            {MODE_LABELS[option]}
          </button>
        ))}
      </div>
      <SourceFields
        mode={mode}
        url={url}
        busy={busy}
        onUrl={onUrl}
        onFileChange={clearStatus}
      />
      {duplicate && <p role="status">Este archivo ya está en tus lecturas.</p>}
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      <div className="learning-actions">
        {duplicate ? (
          <>
            <button
              type="button"
              className="primary"
              disabled={busy}
              onClick={() => onOpen(duplicate)}
            >
              Abrir lectura existente
            </button>
            <button
              type="submit"
              className="secondary"
              value="copy"
              disabled={busy}
            >
              {busy ? "Importando…" : "Importar copia"}
            </button>
          </>
        ) : (
          <button className="primary" disabled={busy}>
            {busy ? "Importando…" : "Abrir en el lector"}
          </button>
        )}
        {busy && <progress aria-label="Importando lectura" />}
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={onClose}
        >
          Cerrar
        </button>
      </div>
    </form>
  );
}
