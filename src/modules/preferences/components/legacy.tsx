"use client";

import { useEffect, useState } from "react";
import { legacySettings } from "../services/legacy";
import { usePreferences } from "./provider";

function usePrevious(deckId?: string) {
  const [previous, setPrevious] = useState<ReturnType<typeof legacySettings>>();
  useEffect(() => {
    try {
      const saved = legacySettings((key) => localStorage.getItem(key), deckId);
      queueMicrotask(() => setPrevious(saved));
    } catch {
      /* Storage may be disabled. */
    }
  }, [deckId]);
  return previous;
}
export function RestoreSettings({ deckId }: { deckId?: string }) {
  const previous = usePrevious(deckId);
  const [failed, setFailed] = useState(false);
  const [device, setDevice] = useState<string[]>([]);
  const { explicit, update, owner } = usePreferences(
    deckId ? `deck:${deckId}` : "global",
  );
  useEffect(() => {
    if (deckId) return;
    try {
      const keys = [
        "vokai-reader-settings",
        "vokai-reader-chapter-translation",
      ].filter(
        (key) =>
          localStorage.getItem(key) !== null &&
          localStorage.getItem(key + ":" + owner) === null,
      );
      queueMicrotask(() => setDevice(keys));
    } catch {
      /* Storage unavailable. */
    }
  }, [owner, deckId]);
  if (!previous) return null;
  const changes = Object.fromEntries(
    Object.entries(previous.values).filter(
      ([key]) => !Object.hasOwn(explicit, key),
    ),
  );
  const hasChanges = Object.keys(changes).length > 0;
  if (!hasChanges && !device.length) return null;
  return (
    <details>
      <summary>Ajustes anteriores de este navegador</summary>
      <p>
        Se recuperarán solo las preferencias que aún no hayas configurado
        {deckId ? " en este mazo" : ""}.
      </p>
      {hasChanges && (
        <button
          type="button"
          className="secondary"
          onClick={() => void update(changes)}
        >
          Recuperar preferencias
        </button>
      )}
      {device.length > 0 && (
        <button
          type="button"
          className="secondary"
          onClick={() => {
            try {
              for (const key of device) {
                const raw = localStorage.getItem(key);
                if (
                  raw !== null &&
                  localStorage.getItem(key + ":" + owner) === null
                )
                  localStorage.setItem(key + ":" + owner, raw);
              }
              setDevice([]);
            } catch {
              setFailed(true);
            }
          }}
        >
          Recuperar apariencia y traducción por capítulo
        </button>
      )}
      {failed && (
        <p role="alert">
          No se pudieron recuperar los ajustes del dispositivo.
        </p>
      )}
    </details>
  );
}
export function usePreviousReaderVoice() {
  return usePrevious()?.voice;
}
