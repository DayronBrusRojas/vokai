import type { Rating } from "../../domain/decks.ts";
import { nextReview } from "../../domain/review.ts";
import { inDeck } from "./types.ts";

export async function recordReview(
  owner: string,
  deck: string,
  card: string,
  event: string,
  rating: Rating,
  activeMs?: number,
  expectedInterval?: number,
) {
  return inDeck(
    owner,
    deck,
    async (client, cards) => {
      if (!cards.some((item) => item.id === card)) return;
      const replay = await client.query<{
        due_at: Date;
        interval_days: number;
        deck_id: string;
        card_id: string;
        rating: Rating;
      }>(
        "SELECT due_at, interval_days, deck_id, card_id, rating FROM vokai_review_event WHERE owner_id=$1 AND id=$2",
        [owner, event],
      );
      const existing = replay.rows[0];
      if (existing) {
        if (
          existing.deck_id !== deck ||
          existing.card_id !== card ||
          existing.rating !== rating
        )
          return;
        return { dueAt: existing.due_at, intervalDays: existing.interval_days };
      }
      const state = await client.query<{ interval_days: number; due_at: Date }>(
        "SELECT interval_days, due_at FROM vokai_review_state WHERE owner_id=$1 AND deck_id=$2 AND card_id=$3",
        [owner, deck, card],
      );
      const previous = state.rows[0];
      const now = new Date();
      const interval = previous?.interval_days ?? 0;
      if (
        expectedInterval !== undefined &&
        (expectedInterval !== interval || (previous && previous.due_at > now))
      )
        return "schedule-conflict";
      const next = nextReview(now, rating, interval);
      const inserted = await client.query(
        "INSERT INTO vokai_review_event(owner_id,id,deck_id,card_id,rating,due_at,interval_days,active_ms) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING",
        [
          owner,
          event,
          deck,
          card,
          rating,
          next.dueAt,
          next.intervalDays,
          activeMs ?? null,
        ],
      );
      if (!inserted.rowCount) return;
      await client.query(
        `INSERT INTO vokai_review_state(owner_id,deck_id,card_id,due_at,interval_days) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (owner_id,deck_id,card_id) DO UPDATE SET due_at=excluded.due_at, interval_days=excluded.interval_days`,
        [owner, deck, card, next.dueAt, next.intervalDays],
      );
      return { dueAt: next.dueAt, intervalDays: next.intervalDays };
    },
    true,
  );
}
