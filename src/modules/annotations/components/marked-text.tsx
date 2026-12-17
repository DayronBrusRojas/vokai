import { StickyNote } from "lucide-react";
import type { Annotation } from "../policy";
import { segments, type Mark } from "../services/marks";
import styles from "./ink.module.css";

export function markedText(text: string, start: number, marks?: Mark[]) {
  if (!marks?.length || !text) return text;
  return segments(start, start + text.length, marks).map(
    ({ from, to, items }) => {
      let value: React.ReactNode = text.slice(from - start, to - start);
      for (const { id, color, kind } of items) {
        value = (
          <span
            key={id}
            className={styles.ink}
            data-color={color}
            data-mark={kind}
          >
            {value}
          </span>
        );
      }
      return <span key={from}>{value}</span>;
    },
  );
}

export function NotePin({
  items,
  onOpen,
}: {
  items: Annotation[];
  onOpen: (items: Annotation[]) => void;
}) {
  const first = items[0];
  if (!first) return null;
  const label =
    items.length > 1 ? "Ver notas de este párrafo" : "Abrir nota adhesiva";
  return (
    <button
      type="button"
      lang="es"
      aria-label={label}
      title={label}
      data-color={first.color}
      className={styles.pin}
      onClick={() => onOpen(items)}
    >
      <StickyNote aria-hidden size={19} strokeWidth={1.7} />
    </button>
  );
}
