"use client";

import { useCallback, useEffect, useState } from "react";

type WebkitDocument = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};
type WebkitElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

const fullscreenElement = () =>
  document.fullscreenElement ??
  (document as WebkitDocument).webkitFullscreenElement ??
  null;

/**
 * Browser fullscreen for the reader: hides the address bar and system bars
 * of tablets where the browser allows it. `onLeave` runs when the learner
 * leaves fullscreen with the system gesture or Escape.
 */
export function useFullscreen(onLeave: () => void) {
  const [active, setActive] = useState(false);

  useEffect(() => {
    const change = () => {
      const on = Boolean(fullscreenElement());
      setActive(on);
      if (!on) onLeave();
    };
    document.addEventListener("fullscreenchange", change);
    document.addEventListener("webkitfullscreenchange", change);
    return () => {
      document.removeEventListener("fullscreenchange", change);
      document.removeEventListener("webkitfullscreenchange", change);
    };
  }, [onLeave]);

  const enter = useCallback(() => {
    const root = document.documentElement as WebkitElement;
    try {
      const request = root.requestFullscreen
        ? root.requestFullscreen({ navigationUI: "hide" })
        : root.webkitRequestFullscreen?.();
      void Promise.resolve(request).catch(() => {
        // Not allowed here (iPhone Safari): the reader still hides its bars.
      });
    } catch {
      // Same fallback as above.
    }
  }, []);

  const exit = useCallback(() => {
    if (!fullscreenElement()) return;
    const doc = document as WebkitDocument;
    void Promise.resolve(
      document.exitFullscreen
        ? document.exitFullscreen()
        : doc.webkitExitFullscreen?.(),
    ).catch(() => {});
  }, []);

  return { active, enter, exit };
}
