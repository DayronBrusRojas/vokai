"use client";
import { useEffect, useMemo, useState } from "react";
import type { Annotation } from "../policy";
import { indexMarks, sameAnchor, type Anchor } from "../services/marks";

type Sheet = { items: Annotation[] } | { draft: Annotation };

async function send<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...options });
  if (response.status === 401) window.location.replace("/login");
  const data = await response.json();
  if (!response.ok)
    throw new Error(data.error || "No se pudo guardar la anotación.");
  return data;
}

export function useAnnotations(
  endpoint: string,
  chapter: number,
  paragraphs: string[],
  dismissSelection: () => void,
) {
  const url = endpoint + "/annotations";
  const [items, setItems] = useState<Annotation[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const [sheet, setSheet] = useState<Sheet>();
  const [color, setColor] = useState<Annotation["color"]>("gold");

  useEffect(() => {
    const controller = new AbortController();
    send<Annotation[]>(url + "?chapter=" + chapter, {
      signal: controller.signal,
    })
      .then((result) => {
        if (controller.signal.aborted) return;
        setLoadFailed(false);
        setItems((current) => [
          ...result.filter(
            (saved) => !current.some((mark) => mark.id === saved.id),
          ),
          ...current,
        ]);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadFailed(true);
      });
    return () => controller.abort();
  }, [url, chapter, attempt]);

  const groups = useMemo(
    () => indexMarks(paragraphs, items),
    [items, paragraphs],
  );

  function close() {
    setError("");
    setSheet(undefined);
  }
  function edit(draft: Annotation) {
    dismissSelection();
    setError("");
    setSheet({ draft });
  }
  function open(marks = items) {
    dismissSelection();
    if (marks.length === 1 && marks !== items) return edit(marks[0]);
    setSheet({ items: marks });
  }
  async function persist(item: Annotation, remove = false) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (remove) {
        await send(url + "?id=" + item.id, { method: "DELETE" });
        setItems((current) => current.filter((x) => x.id !== item.id));
      } else {
        const saved = await send<Annotation>(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(item),
        });
        setItems((current) =>
          [...current.filter((x) => x.id !== saved.id), saved].sort(
            (a, b) =>
              a.startParagraph - b.startParagraph ||
              a.startOffset - b.startOffset,
          ),
        );
        setColor(saved.color);
      }
      close();
      dismissSelection();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "No se pudo guardar la anotación.",
      );
      if (!sheet) setSheet({ draft: item });
    } finally {
      setBusy(false);
    }
  }
  function mark(anchor: Anchor, kind: Annotation["kind"]) {
    const existing = items.find(
      (item) => item.kind === kind && sameAnchor(item, anchor),
    );
    if (existing) return edit(existing);
    const item = {
      ...anchor,
      kind,
      color,
      note: "",
      chapter,
      id: crypto.randomUUID(),
    };
    if (kind === "note") return edit(item);
    void persist(item);
  }

  return {
    items,
    groups,
    paragraphs,
    busy,
    error,
    sheet,
    close,
    edit,
    open,
    persist,
    mark,
    color,
    setColor,
    loadFailed,
    reload: () => retry((n) => n + 1),
  };
}
export type Notebook = ReturnType<typeof useAnnotations>;
