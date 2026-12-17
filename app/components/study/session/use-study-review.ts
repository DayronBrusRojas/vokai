"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Rating, StudyCard } from "../../../../src/domain/decks";

const IDLE_AFTER_MS = 30_000;
const MAX_ACTIVE_MS = 300_000;

async function patchReview(
  deckId: string,
  cardId: string,
  eventId: string,
  rating: Rating,
  activeMs: number,
  expectedInterval: number,
) {
  const response = await fetch(`/api/decks/${deckId}`, {
    method: "PATCH",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "review",
      cardId,
      eventId,
      rating,
      activeMs,
      expectedInterval,
    }),
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || "No se pudo guardar el repaso.");
  }
  return data as { dueAt: string; intervalDays: number };
}

/**
 * Time the learner actively spends on the current card: it only counts while
 * the tab is visible and focused and stops after 30 s without input.
 */
function useActiveTime(card: StudyCard | undefined, paused: boolean) {
  const activeTime = useRef(0);
  useEffect(() => {
    activeTime.current = 0;
  }, [card?.id]);
  useEffect(() => {
    if (!card || paused) return;
    let lastAction = performance.now();
    let lastTick = lastAction;
    const markActivity = () => {
      lastAction = performance.now();
    };
    const timer = window.setInterval(() => {
      const now = performance.now();
      if (
        !document.hidden &&
        document.hasFocus() &&
        now - lastAction <= IDLE_AFTER_MS
      ) {
        activeTime.current = Math.min(
          MAX_ACTIVE_MS,
          activeTime.current + Math.min(1000, now - lastTick),
        );
      }
      lastTick = now;
    }, 1000);
    window.addEventListener("pointerdown", markActivity);
    window.addEventListener("keydown", markActivity);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pointerdown", markActivity);
      window.removeEventListener("keydown", markActivity);
    };
  }, [card, paused]);
  return activeTime;
}

/**
 * Sends a rating for the revealed card. A failed request keeps its event id,
 * so retrying the same rating never records the review twice.
 */
export function useStudyReview({
  deckId,
  reviewStates,
  card,
  enabled,
  paused,
  onRated,
  onCompleted,
  stopAudio,
}: {
  deckId: string;
  reviewStates: Record<string, number>;
  card: StudyCard | undefined;
  enabled: boolean;
  paused: boolean;
  onRated: () => void;
  onCompleted: () => Promise<unknown>;
  stopAudio: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [retryRating, setRetryRating] = useState<Rating>();
  const [nextDue, setNextDue] = useState<string>();
  const previous = useRef<{
    eventId: string;
    rating: Rating;
    activeMs: number;
  } | null>(null);
  const sending = useRef(false);
  const activeTime = useActiveTime(card, paused || pending);

  const rate = useCallback(
    async (rating: Rating) => {
      if (!card || sending.current || !enabled) return;
      if (retryRating && retryRating !== rating) return;
      sending.current = true;
      stopAudio();
      setPending(true);
      setError("");
      const action = previous.current ?? {
        eventId: crypto.randomUUID(),
        rating,
        activeMs: Math.round(activeTime.current),
      };
      previous.current = action;
      try {
        const review = await patchReview(
          deckId,
          card.id,
          action.eventId,
          action.rating,
          action.activeMs,
          reviewStates[card.id] ?? 0,
        );
        setNextDue((current) =>
          !current || review.dueAt < current ? review.dueAt : current,
        );
        previous.current = null;
        setRetryRating(undefined);
        onRated();
        void onCompleted().catch(() => {});
      } catch (failure) {
        setRetryRating(action.rating);
        setError(
          failure instanceof Error
            ? failure.message
            : "Error al registrar el repaso.",
        );
      } finally {
        sending.current = false;
        setPending(false);
      }
    },
    [
      activeTime,
      card,
      deckId,
      enabled,
      onCompleted,
      onRated,
      retryRating,
      reviewStates,
      stopAudio,
    ],
  );

  return {
    rate,
    pending,
    error,
    retryRating,
    nextDue,
    isSending: () => sending.current,
  };
}
