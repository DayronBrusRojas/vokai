import type { DeckDetail, DeckSummary } from "../../domain/decks.ts";
import { database } from "../database.ts";
import type { DeckRow } from "./types.ts";

const dueIds = `ARRAY(SELECT card->>'id' FROM jsonb_array_elements(d.cards) card
  WHERE NOT EXISTS (SELECT 1 FROM vokai_review_state r
    WHERE r.owner_id=d.owner_id AND r.deck_id=d.id AND r.card_id::text=card->>'id' AND r.due_at > now())) AS due_ids`;

const newIds = `ARRAY(SELECT card->>'id' FROM jsonb_array_elements(d.cards) card
  WHERE NOT EXISTS (SELECT 1 FROM vokai_review_state r
    WHERE r.owner_id=d.owner_id AND r.deck_id=d.id AND r.card_id::text=card->>'id')) AS new_ids`;

const reviewStates = `LATERAL (
  SELECT count(*) FILTER (WHERE interval_days=0)::int AS learning_count,
    count(*) FILTER (WHERE interval_days>0 AND due_at<=now())::int AS review_count,
    coalesce(jsonb_object_agg(card_id, interval_days), '{}'::jsonb) AS review_states
  FROM vokai_review_state r
  WHERE r.owner_id=d.owner_id AND r.deck_id=d.id
) review`;

const readingOrigin = `LEFT JOIN LATERAL (
  SELECT r.id AS reading_id,r.title AS reading_title FROM vokai_reading_deck_link link
  JOIN vokai_reading r ON r.owner_id=link.owner_id AND r.id=link.reading_id
  WHERE link.owner_id=d.owner_id AND link.deck_id=d.id
  ORDER BY (r.deck_id=d.id) DESC,link.created_at,r.id LIMIT 1
) origin ON true`;

const lastReviewed = `(SELECT max(e.created_at) FROM vokai_review_event e WHERE e.owner_id=d.owner_id AND e.deck_id=d.id) AS last_reviewed_at`;

function summarize(row: DeckRow): DeckSummary {
  return {
    id: row.id,
    title: row.input.title,
    level: row.input.level,
    stage: row.stage,
    progress: row.progress,
    total: row.cards.length,
    newCount: row.new_ids?.length ?? 0,
    learningCount: row.learning_count,
    reviewCount: row.review_count,
    description: row.description ?? "",
    targetDeckId: row.target_deck_id,
    due: row.due_ids?.length ?? 0,
    createdAt: row.created_at?.toISOString(),
    cardsRequested: row.input.maxCards,
    sourceUrl: row.source_url,
    readingTitle: row.reading_title ?? undefined,
    readingId: row.reading_id ?? undefined,
    lastReviewedAt: row.last_reviewed_at?.toISOString(),
    error: row.error,
    errorKind: row.error_kind ?? null,
  };
}

export async function listDecks(owner: string) {
  const { rows } = await database().query<DeckRow>(
    `SELECT d.*, ${dueIds}, ${newIds}, review.*, origin.*, ${lastReviewed}
      FROM vokai_deck d CROSS JOIN ${reviewStates} ${readingOrigin}
      WHERE d.owner_id=$1 AND (d.target_deck_id IS NULL OR d.stage<>'completed') ORDER BY d.created_at DESC LIMIT 100`,
    [owner],
  );
  return rows.map(summarize);
}

export async function getDeck(
  owner: string,
  id: string,
): Promise<DeckDetail | undefined> {
  const {
    rows: [row],
  } = await database().query<DeckRow>(
    `SELECT d.*, ${dueIds}, ${newIds}, review.*, origin.*, ${lastReviewed} FROM vokai_deck d CROSS JOIN ${reviewStates} ${readingOrigin} WHERE d.owner_id=$1 AND d.id=$2`,
    [owner, id],
  );
  return (
    row && {
      ...summarize(row),
      cards: row.cards,
      sourceUrl: row.source_url,
      dueIds: row.due_ids ?? [],
      newIds: row.new_ids ?? [],
      reviewStates: row.review_states,
    }
  );
}
