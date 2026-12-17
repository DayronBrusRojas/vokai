"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { playStudyAudio } from "../study-audio";
import type { StudyPrefs } from "./study-prefs";

/**
 * Plays the clips of the visible card face in sequence. Automatic playback
 * waits for the stored preferences and runs once per face.
 */
export function useStudyAudio({
  containerRef,
  prefs,
  prefsReady,
  cardId,
  clipKeys,
  reveal,
  editing,
}: {
  containerRef: RefObject<HTMLDivElement | null>;
  prefs: StudyPrefs;
  prefsReady: boolean;
  cardId: string | undefined;
  clipKeys: string | undefined;
  reveal: boolean;
  editing: boolean;
}) {
  const [blocked, setBlocked] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const lastFace = useRef("");

  const stop = useCallback(() => {
    controller.current?.abort();
    controller.current = null;
    containerRef.current
      ?.querySelectorAll("audio")
      .forEach((element) => element.pause());
    window.speechSynthesis?.cancel();
  }, [containerRef]);

  const clipsForFace = useCallback(() => {
    const roles = reveal
      ? [
          ...(prefs.autoWord ? ["word"] : []),
          ...(prefs.autoSource && prefs.showSentence ? ["source"] : []),
          ...(prefs.autoExample && prefs.showExample ? ["example"] : []),
        ]
      : prefs.autoFront
        ? ["word"]
        : [];
    return roles.flatMap((role) => {
      const audio = containerRef.current?.querySelector<HTMLAudioElement>(
        `[data-audio-role="${role}"] audio`,
      );
      return audio ? [audio] : [];
    });
  }, [
    containerRef,
    reveal,
    prefs.autoFront,
    prefs.autoWord,
    prefs.autoSource,
    prefs.autoExample,
    prefs.showSentence,
    prefs.showExample,
  ]);

  const start = useCallback(
    (clips: HTMLAudioElement[]) => {
      stop();
      setBlocked(false);
      const run = new AbortController();
      controller.current = run;
      void playStudyAudio(clips, {
        rate: prefs.playbackRate,
        pauseMs: prefs.audioPauseMs,
        signal: run.signal,
      }).then((outcome) => {
        if (controller.current !== run) return;
        controller.current = null;
        if (outcome === "blocked") setBlocked(true);
      });
    },
    [stop, prefs.playbackRate, prefs.audioPauseMs],
  );

  useEffect(() => {
    if (!prefs.autoAudio || editing) stop();
    return stop;
  }, [cardId, reveal, editing, prefs.autoAudio, stop]);

  useEffect(() => {
    const face = `${cardId}:${reveal}`;
    const timer = setTimeout(() => {
      if (!cardId || !prefsReady || editing || !prefs.autoAudio) return;
      if (lastFace.current === face) return;
      const clips = clipsForFace();
      if (!clips.length) return;
      lastFace.current = face;
      start(clips);
    }, 0);
    return () => clearTimeout(timer);
  }, [
    cardId,
    reveal,
    editing,
    clipKeys,
    prefsReady,
    prefs.autoAudio,
    clipsForFace,
    start,
  ]);

  return {
    stop,
    blocked,
    setBlocked,
    retry: () => start(clipsForFace()),
  };
}
