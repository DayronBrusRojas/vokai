"use client";
import {
  Highlighter,
  Underline,
  Strikethrough,
  StickyNote,
  Check,
} from "lucide-react";
import type { Annotation } from "../policy";
import { sameAnchor, type Anchor } from "../services/marks";
import type { Notebook } from "../hooks/use-annotations";
import styles from "./tools.module.css";

export const tools = [
  ["highlight", "Resaltar", Highlighter],
  ["underline", "Subrayar", Underline],
  ["strike", "Tachar", Strikethrough],
  ["note", "Nota adhesiva", StickyNote],
] as const;
export const colors = [
  ["gold", "Ámbar", "#f8ce68", "#fff0ba"],
  ["rose", "Rosa", "#f19aa9", "#ffdde3"],
  ["sage", "Salvia", "#98c9a0", "#d9efda"],
  ["blue", "Azul", "#94bdfa", "#dceaff"],
] as const;

type Color = Annotation["color"];
export function Palette({
  value,
  change,
}: {
  value: Color;
  change: (color: Color) => void;
}) {
  return (
    <div className={styles.palette} role="group" aria-label="Color de la marca">
      {colors.map(([color, label, ink]) => (
        <button
          type="button"
          key={color}
          aria-label={label}
          title={label}
          aria-pressed={color === value}
          onClick={() => change(color)}
        >
          <span style={{ backgroundColor: ink }}>
            {value === color && <Check aria-hidden size={13} strokeWidth={3} />}
          </span>
        </button>
      ))}
    </div>
  );
}

export function AnnotationTools({
  book,
  anchor,
}: {
  book: Notebook;
  anchor: Anchor;
}) {
  return (
    <div className={styles.tools} role="group" aria-label="Anotar en el libro">
      <div className={styles.icons}>
        {tools.map(([kind, label, Icon]) => {
          const exists = book.items.some(
            (x) => x.kind === kind && sameAnchor(x, anchor),
          );
          const action = exists ? "Editar marca · " + label : label;
          return (
            <button
              type="button"
              key={kind}
              title={action}
              aria-label={action}
              aria-pressed={exists}
              disabled={book.busy}
              onClick={() => book.mark(anchor, kind)}
            >
              <Icon aria-hidden size={18} />
            </button>
          );
        })}
      </div>
      <Palette value={book.color} change={book.setColor} />
    </div>
  );
}
