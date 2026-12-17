"use client";

import { useCallback, useSyncExternalStore, type SetStateAction } from "react";

type Parse<T> = (raw: string | null) => T;

const listeners = new Map<string, Set<() => void>>();
const cache = new Map<string, { raw: string | null; value: unknown }>();

function readRaw(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function snapshot<T>(key: string, parse: Parse<T>): T {
  const raw = readRaw(key);
  const hit = cache.get(key);
  if (hit && hit.raw === raw) return hit.value as T;
  const value = parse(raw);
  cache.set(key, { raw, value });
  return value;
}

function notify(key: string) {
  listeners.get(key)?.forEach((listener) => listener());
}

/**
 * Browser preference persisted in localStorage. The server render and the
 * hydration pass use `fallback`; the stored value is applied right after, so
 * the markup never mismatches. Client-only mounts read storage immediately.
 */
export function useStoredState<T>(
  key: string,
  fallback: T,
  parse: Parse<T>,
): [T, (update: SetStateAction<T>) => void] {
  const subscribe = useCallback(
    (listener: () => void) => {
      const set = listeners.get(key) ?? new Set();
      set.add(listener);
      listeners.set(key, set);
      const onStorage = (event: StorageEvent) => {
        if (event.key === key) listener();
      };
      window.addEventListener("storage", onStorage);
      return () => {
        set.delete(listener);
        window.removeEventListener("storage", onStorage);
      };
    },
    [key],
  );
  const value = useSyncExternalStore(
    subscribe,
    () => snapshot(key, parse),
    () => fallback,
  );
  const update = useCallback(
    (next: SetStateAction<T>) => {
      const current = snapshot(key, parse);
      const resolved =
        typeof next === "function"
          ? (next as (previous: T) => T)(current)
          : next;
      const raw = JSON.stringify(resolved);
      try {
        localStorage.setItem(key, raw);
        cache.set(key, { raw, value: resolved });
      } catch {
        // Storage can be full or blocked; keep the value for this session.
        cache.set(key, { raw: readRaw(key), value: resolved });
      }
      notify(key);
    },
    [key, parse],
  );
  return [value, update];
}
