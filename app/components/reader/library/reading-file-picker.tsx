"use client";

import { useId, useRef, useState } from "react";
import {
  maxReadingFileBytes,
  readingFileFormats,
  readingFileFormat,
} from "../../../../src/domain/reading";

export function ReadingFilePicker({
  disabled = false,
  onSelectionChange,
}: {
  disabled?: boolean;
  onSelectionChange?: () => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const choose = useRef<HTMLButtonElement>(null);
  const [file, setFile] = useState<File>();
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);

  function select(files: FileList) {
    const field = input.current;
    if (!field || !files.length) return;
    const item = files[0];
    const problem =
      files.length !== 1
        ? "Selecciona un archivo cada vez."
        : !readingFileFormat(item.name)
          ? "Selecciona un archivo EPUB, PDF, DOCX o TXT."
          : item.size > maxReadingFileBytes
            ? "El archivo supera los 8 MB."
            : item.size === 0
              ? "El archivo está vacío."
              : "";
    if (problem) {
      const previous = new DataTransfer();
      if (file) previous.items.add(file);
      field.files = previous.files;
    } else {
      if (field.files !== files) field.files = files;
      setFile(item);
    }
    setError(problem);
    onSelectionChange?.();
  }

  return (
    <fieldset
      className="reading-file"
      disabled={disabled}
      data-dragging={dragging || undefined}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = disabled ? "none" : "copy";
        if (!disabled) setDragging(true);
      }}
      onDragLeave={(event) => {
        if (
          !(event.relatedTarget instanceof Node) ||
          !event.currentTarget.contains(event.relatedTarget)
        )
          setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        if (!disabled) select(event.dataTransfer.files);
      }}
    >
      <legend>Archivo de lectura</legend>
      <input
        ref={input}
        className="visually-hidden"
        type="file"
        name="file"
        tabIndex={-1}
        aria-label="Archivo de lectura"
        required
        aria-describedby={file ? undefined : id}
        onInvalid={(event) => {
          event.preventDefault();
          setError((current) => current || "Elige un archivo para importar.");
          choose.current?.focus();
        }}
        accept={readingFileFormats.map((format) => "." + format).join(",")}
        onChange={(event) => {
          if (event.target.files) select(event.target.files);
        }}
      />
      <div className="reading-file-main">
        <div aria-live="polite">
          {file ? (
            <>
              <strong title={file.name}>{file.name}</strong>
              <small>
                {readingFileFormat(file.name)?.toUpperCase()} ·{" "}
                {formatSize(file.size)}
              </small>
            </>
          ) : (
            <>
              <strong>Arrastra un archivo aquí</strong>
              <small id={id}>
                EPUB, PDF con texto, DOCX o TXT · Hasta 8 MB
              </small>
            </>
          )}
        </div>
        <div className="reading-file-actions">
          <button
            ref={choose}
            className="secondary"
            type="button"
            onClick={() => input.current?.click()}
          >
            {file ? "Reemplazar" : "Elegir archivo"}
          </button>
          {file && (
            <button
              type="button"
              className="link"
              onClick={() => {
                if (input.current) input.current.value = "";
                setFile(undefined);
                setError("");
                onSelectionChange?.();
                choose.current?.focus();
              }}
            >
              Quitar
            </button>
          )}
        </div>
      </div>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
    </fieldset>
  );
}

function formatSize(bytes: number) {
  const unit = bytes < 1_000 ? "B" : bytes < 1_000_000 ? "KB" : "MB";
  const value = bytes / (unit === "B" ? 1 : unit === "KB" ? 1_000 : 1_000_000);
  return (
    new Intl.NumberFormat("es", { maximumFractionDigits: 1 }).format(value) +
    " " +
    unit
  );
}
