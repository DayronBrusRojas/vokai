"use client";

import { useEffect, useRef, useSyncExternalStore, type RefObject } from "react";
import {
  autoScrollPixelsPerSecond,
  defaultReaderSettings,
  parseReaderSettings,
  type ReaderSettings,
} from "../../../../src/domain/reader-settings";
import { usePreferences } from "../../../../src/modules/preferences";
import { useStoredState } from "../../ui/use-stored-state";

/** Appearance and reading preferences stored in this browser. */
export function useReaderSettings() {
  const { owner } = usePreferences();
  return useStoredState<ReaderSettings>(
    `vokai-reader-settings:${owner}`,
    defaultReaderSettings,
    parseReaderSettings,
  );
}

function subscribeScheme(callback: () => void) {
  const query = window.matchMedia("(prefers-color-scheme: dark)");
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

/** True when the operating system prefers a dark color scheme. */
export function usePrefersDark() {
  return useSyncExternalStore(
    subscribeScheme,
    () => window.matchMedia("(prefers-color-scheme: dark)").matches,
    () => false,
  );
}

const noopSubscribe = () => () => {};

/** Whether the Screen Wake Lock API exists in this browser. */
export function useWakeLockSupport() {
  return useSyncExternalStore(
    noopSubscribe,
    () => "wakeLock" in navigator,
    () => false,
  );
}

/** Keeps the screen on while `enabled`; the lock is re-acquired on return. */
export function useWakeLock(enabled: boolean) {
  useEffect(() => {
    if (!enabled || !("wakeLock" in navigator)) return;
    let sentinel: WakeLockSentinel | undefined;
    let cancelled = false;
    async function acquire() {
      if (document.visibilityState !== "visible" || sentinel) return;
      try {
        const lock = await navigator.wakeLock.request("screen");
        if (cancelled) {
          void lock.release();
          return;
        }
        sentinel = lock;
        lock.addEventListener("release", () => {
          if (sentinel === lock) sentinel = undefined;
        });
      } catch {
        // Denied (battery saver, no user gesture): reading continues normally.
      }
    }
    const visible = () => void acquire();
    void acquire();
    document.addEventListener("visibilitychange", visible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", visible);
      void sentinel?.release();
    };
  }, [enabled]);
}

/**
 * Smooth auto scroll driven by requestAnimationFrame. It pauses for a moment
 * after any manual interaction and while text is selected or `paused`, and
 * stops itself at the end of the page.
 */
export function useAutoScroll({
  enabled,
  speed,
  paused,
  onEnd,
}: {
  enabled: boolean;
  speed: number;
  paused: boolean;
  onEnd: () => void;
}) {
  const pausedRef = useRef(paused);
  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);
  const onEndRef = useRef(onEnd);
  useEffect(() => {
    onEndRef.current = onEnd;
  }, [onEnd]);
  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    let last = 0;
    let carry = 0;
    let holdUntil = 0;
    const hold = () => {
      holdUntil = performance.now() + 2500;
    };
    const events = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    for (const name of events)
      window.addEventListener(name, hold, { passive: true });
    function tick(now: number) {
      const delta = last ? Math.min(100, now - last) : 0;
      last = now;
      const selecting = Boolean(window.getSelection()?.toString().trim());
      if (
        !pausedRef.current &&
        !selecting &&
        now >= holdUntil &&
        !document.hidden
      ) {
        carry += (autoScrollPixelsPerSecond(speed) * delta) / 1000;
        const step = Math.floor(carry);
        if (step >= 1) {
          carry -= step;
          const before = window.scrollY;
          window.scrollBy({ top: step, behavior: "instant" });
          const atEnd =
            window.scrollY === before ||
            window.scrollY + window.innerHeight >=
              document.documentElement.scrollHeight - 2;
          if (atEnd) {
            onEndRef.current();
            return;
          }
        }
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      for (const name of events) window.removeEventListener(name, hold);
    };
  }, [enabled, speed]);
}

const focusable =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, [tabindex]:not([tabindex="-1"])';

/**
 * Focus management shared by the drawer and the settings sheet: moves focus in,
 * optionally traps Tab, closes on Escape and returns focus to the opener.
 */
export function useDialogFocus(
  container: RefObject<HTMLElement | null>,
  {
    onClose,
    trap,
    initial,
  }: {
    onClose: () => void;
    trap: boolean;
    initial?: RefObject<HTMLElement | null>;
  },
) {
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const node = container.current;
    (initial?.current ?? node?.querySelector<HTMLElement>(focusable))?.focus({
      preventScroll: true,
    });
    function keydown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.stopPropagation();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab" || !trap || !node) return;
      const items = [...node.querySelectorAll<HTMLElement>(focusable)].filter(
        (item) => item.offsetParent !== null,
      );
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      } else if (!node.contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", keydown, true);
    return () => {
      document.removeEventListener("keydown", keydown, true);
      // Only restore when nothing else took focus (e.g. a click on the page).
      const active = document.activeElement;
      if (opener?.isConnected && (!active || active === document.body))
        opener.focus({ preventScroll: true });
    };
  }, [container, initial, trap]);
}
