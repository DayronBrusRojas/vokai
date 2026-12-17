"use client";
import { useEffect, useRef, useState } from "react";
import { BookOpen, PenLine, Trash2, X } from "lucide-react";
import type { Annotation } from "../policy";
import type { Notebook } from "../hooks/use-annotations";
import { excerpt } from "../services/marks";
import { tools, colors, Palette } from "./tools";
import { Drawing } from "./drawing";
import styles from "./notebook.module.css";

function goTo(item: Annotation, close: () => void) {
  close();
  const p = document.querySelector<HTMLElement>(
    `[data-paragraph="${item.startParagraph}"]`,
  );
  const words = Array.from(
    p?.querySelectorAll<HTMLElement>("[data-start]") ?? [],
  );
  const word =
    words.findLast((w) => Number(w.dataset.start) <= item.startOffset) ??
    words[0];
  (word ?? p)?.scrollIntoView({ block: "center" });
  word?.focus({ preventScroll: true });
}

function ChapterList({ items, book }: { items: Annotation[]; book: Notebook }) {
  return (
    <>
      <h2 id="notebook-title">Anotaciones del capítulo</h2>
      {items.map((item) => {
        const tool = tools.find(([kind]) => kind === item.kind)!;
        const Icon = tool[2];
        return (
          <div key={item.id} className={styles.entry}>
            <button
              type="button"
              onClick={() => book.edit(item)}
              aria-label={
                "Editar · " + excerpt(book.paragraphs, item).slice(0, 80)
              }
            >
              <span
                className={styles.sample}
                style={{
                  backgroundColor: colors.find(([c]) => c === item.color)?.[3],
                }}
              >
                <Icon size={18} aria-hidden />
              </span>
              <span>
                <q lang="en">{excerpt(book.paragraphs, item)}</q>
                {item.note && <small>{item.note}</small>}
                {Boolean(item.drawing?.length) && <small>Dibujo a mano</small>}
              </span>
            </button>
            <button
              type="button"
              aria-label="Ir al pasaje"
              title="Ir al pasaje"
              onClick={() => goTo(item, book.close)}
            >
              <BookOpen aria-hidden size={19} />
            </button>
          </div>
        );
      })}
    </>
  );
}

function Editor({ draft, book }: { draft: Annotation; book: Notebook }) {
  const [item, setItem] = useState(draft);
  const [draw, setDraw] = useState(Boolean(item.drawing?.length));
  const [deleting, setDeleting] = useState(false);
  const saved = book.items.some((x) => x.id === item.id);
  const filled = Boolean(item.note.trim() || item.drawing?.length);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void book.persist(item);
      }}
    >
      <h2 id="notebook-title">
        {item.kind === "note" ? "Nota adhesiva" : "Marca de lectura"}
      </h2>
      <blockquote lang="en">{excerpt(book.paragraphs, item)}</blockquote>
      <fieldset disabled={book.busy}>
        <div className={styles.kinds}>
          {tools.map(([kind, label, Icon]) => (
            <button
              key={kind}
              type="button"
              title={label}
              aria-label={label}
              aria-pressed={item.kind === kind}
              onClick={() => setItem({ ...item, kind })}
            >
              <Icon size={19} />
            </button>
          ))}
        </div>
        <section
          className={styles.paper}
          style={{
            backgroundColor: colors.find(([c]) => c === item.color)?.[3],
          }}
        >
          <div className={styles.bar}>
            <Palette
              value={item.color}
              change={(color) => setItem({ ...item, color })}
            />
            <button
              type="button"
              className={styles.pen}
              aria-pressed={draw}
              onClick={() => setDraw(!draw)}
            >
              <PenLine aria-hidden size={16} /> Dibujar
            </button>
          </div>
          <textarea
            aria-label="Texto de la nota"
            maxLength={2000}
            rows={3}
            value={item.note}
            placeholder={
              item.kind === "note" ? "Escribe tu nota…" : "Añadir una nota…"
            }
            onChange={(event) => setItem({ ...item, note: event.target.value })}
          />
          {draw && (
            <Drawing
              lines={item.drawing ?? []}
              change={(drawing) => setItem({ ...item, drawing })}
            />
          )}
        </section>
        {book.error && <p role="alert">{book.error}</p>}
        <div className={styles.footer}>
          {deleting ? (
            <>
              <button
                className="secondary"
                type="button"
                onClick={() => setDeleting(false)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="primary"
                onClick={() => void book.persist(item, true)}
              >
                Confirmar eliminación
              </button>
            </>
          ) : (
            <>
              {saved && (
                <button
                  className="secondary"
                  type="button"
                  onClick={() => setDeleting(true)}
                >
                  <Trash2 size={16} aria-hidden />
                  Eliminar
                </button>
              )}
              <button
                type="submit"
                className="primary"
                disabled={item.kind === "note" && !filled}
              >
                {book.busy ? "Guardando…" : "Guardar"}
              </button>
            </>
          )}
        </div>
      </fieldset>
    </form>
  );
}

export function NotebookDialog({ book }: { book: Notebook }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { sheet } = book;
  useEffect(() => {
    const el = dialog.current;
    if (sheet && !el?.open) el?.showModal();
    if (!sheet) el?.close();
  }, [sheet]);
  return (
    <dialog
      className={styles.dialog}
      ref={dialog}
      aria-labelledby="notebook-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!book.busy) book.close();
      }}
    >
      <button
        className={styles.close}
        aria-label="Cerrar"
        type="button"
        disabled={book.busy}
        onClick={book.close}
      >
        <X size={20} aria-hidden />
      </button>
      {sheet &&
        ("draft" in sheet ? (
          <Editor key={sheet.draft.id} draft={sheet.draft} book={book} />
        ) : (
          <ChapterList items={sheet.items} book={book} />
        ))}
    </dialog>
  );
}
