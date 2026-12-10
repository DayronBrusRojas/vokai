import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { cardSchema } from "../domain/contracts.ts";
import {
  createDeckSchema,
  studyCardSchema,
  type DeckDetail,
  type DeckInput,
  type DeckProgress,
  type DeckSummary,
  type EditCard,
  type Rating,
  type Stage,
  type StudyCard,
} from "../domain/decks.ts";
import { nextReview } from "../domain/review.ts";

export function database() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
  const context = globalThis as typeof globalThis & { vokaiPool?: Pool };
  return (context.vokaiPool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 5,
    connectionTimeoutMillis: 5000,
  }));
}

type Row = {
  id: string;
  owner_id: string;
  input: DeckInput;
  stage: Stage;
  progress: DeckProgress;
  cards: StudyCard[];
  source_url: string | null;
  error: string | null;
  due_ids: string[];
};
type Job = { ownerId: string; id: string; input: DeckInput; token: string };
const dueIds = `ARRAY(SELECT card->>'id' FROM jsonb_array_elements(d.cards) card
  WHERE NOT EXISTS (SELECT 1 FROM vokai_review_state r
    WHERE r.owner_id=d.owner_id AND r.deck_id=d.id AND r.card_id::text=card->>'id' AND r.due_at > now())) AS due_ids`;

function summarize(row: Row): DeckSummary {
  return {
    id: row.id,
    title: row.input.title,
    level: row.input.level,
    stage: row.stage,
    progress: row.progress,
    total: row.cards.length,
    due: row.due_ids.length,
    error: row.error,
  };
}
export async function listDecks(owner: string) {
  const { rows } = await database().query<Row>(
    `SELECT d.*, ${dueIds} FROM vokai_deck d WHERE owner_id=$1 ORDER BY created_at DESC LIMIT 100`,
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
  } = await database().query<Row>(
    `SELECT d.*, ${dueIds} FROM vokai_deck d WHERE owner_id=$1 AND id=$2`,
    [owner, id],
  );
  return (
    row && {
      ...summarize(row),
      cards: row.cards,
      sourceUrl: row.source_url,
      dueIds: row.due_ids,
    }
  );
}
export async function enqueue(owner: string, input: DeckInput) {
  await database().query(
    "INSERT INTO vokai_deck(owner_id,id,input) VALUES ($1,$2,$3) ON CONFLICT (owner_id,id) DO NOTHING",
    [owner, input.requestId, JSON.stringify(input)],
  );
  return input.requestId;
}
export async function retryDeck(owner: string, id: string) {
  return Boolean(
    (
      await database().query(
        "UPDATE vokai_deck SET stage='queued', error=NULL, progress=DEFAULT WHERE owner_id=$1 AND id=$2 AND stage='error'",
        [owner, id],
      )
    ).rowCount,
  );
}
export async function claimJob(): Promise<Job | undefined> {
  const token = randomUUID();
  const {
    rows: [row],
  } = await database().query<Row>(
    `WITH next AS (SELECT owner_id,id FROM vokai_deck
      WHERE stage='queued' OR (lease_until < now() AND stage NOT IN ('completed','error'))
      ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1)
      UPDATE vokai_deck d SET stage='extracting', progress=DEFAULT, lease_token=$1, lease_until=now() + interval '3 minutes'
      FROM next WHERE d.owner_id=next.owner_id AND d.id=next.id RETURNING d.*`,
    [token],
  );
  return (
    row && {
      ownerId: row.owner_id,
      id: row.id,
      input: createDeckSchema.parse(row.input),
      token,
    }
  );
}
export async function touchJob(
  job: Job,
  stage?: Stage,
  progress?: DeckProgress,
) {
  const result = await database().query(
    `UPDATE vokai_deck SET stage=coalesce($4,stage), progress=coalesce($5::jsonb,progress),
      lease_until=now() + interval '3 minutes' WHERE owner_id=$1 AND id=$2 AND lease_token=$3`,
    [
      job.ownerId,
      job.id,
      job.token,
      stage ?? null,
      progress && JSON.stringify(progress),
    ],
  );
  if (!result.rowCount) throw new Error("Job lease expired");
}
export async function finishJob(
  job: Job,
  result: { cards: StudyCard[]; sourceUrl: string | null } | { error: string },
) {
  const failure = "error" in result;
  await database().query(
    `UPDATE vokai_deck SET stage=$4, error=$5, cards=coalesce($6::jsonb,cards), source_url=$7,
      lease_token=NULL, lease_until=NULL WHERE owner_id=$1 AND id=$2 AND lease_token=$3`,
    [
      job.ownerId,
      job.id,
      job.token,
      failure ? "error" : "completed",
      failure ? result.error : null,
      failure ? null : JSON.stringify(result.cards),
      failure ? null : result.sourceUrl,
    ],
  );
}

async function inDeck<T>(
  owner: string,
  id: string,
  run: (client: import("pg").PoolClient, cards: StudyCard[]) => Promise<T>,
) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const {
      rows: [row],
    } = await client.query<Row>(
      "SELECT cards FROM vokai_deck WHERE owner_id=$1 AND id=$2 AND stage='completed' FOR UPDATE",
      [owner, id],
    );
    const result = row && (await run(client, row.cards));
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function updateCard(
  owner: string,
  deck: string,
  id: string,
  edit: EditCard,
) {
  return inDeck(owner, deck, async (client, cards) => {
    const index = cards.findIndex((card) => card.id === id);
    const current = cards[index];
    if (!current) return;
    if (current.revision !== edit.revision) return "conflict";
    const existingExample = current.examples[0];
    const audio = current.audio?.filter(
      (item) =>
        item.role !== "example" ||
        item.exampleIndex !== 0 ||
        existingExample.text === edit.example,
    );
    const payload = cardSchema.parse({
      ...current,
      translation: edit.translation,
      evidence: { ...current.evidence, translation: edit.sourceTranslation },
      revision: current.revision + 1,
      audio,
      examples: [
        { text: edit.example, translation: edit.exampleTranslation },
        ...current.examples.slice(1),
      ],
    });
    cards[index] = studyCardSchema.parse({
      ...current,
      ...payload,
      audioStatus:
        audio?.length === 3
          ? "ready"
          : audio?.length
            ? "partial"
            : "unavailable",
    });
    await client.query(
      "UPDATE vokai_deck SET cards=$3 WHERE owner_id=$1 AND id=$2",
      [owner, deck, JSON.stringify(cards)],
    );
    return "updated";
  });
}

export async function recordReview(
  owner: string,
  deck: string,
  card: string,
  event: string,
  rating: Rating,
) {
  return inDeck(owner, deck, async (client, cards) => {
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
    const state = await client.query<{ interval_days: number }>(
      "SELECT interval_days FROM vokai_review_state WHERE owner_id=$1 AND deck_id=$2 AND card_id=$3",
      [owner, deck, card],
    );
    const next = nextReview(
      new Date(),
      rating,
      state.rows[0]?.interval_days ?? 0,
    );
    const inserted = await client.query(
      "INSERT INTO vokai_review_event(owner_id,id,deck_id,card_id,rating,due_at,interval_days) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING",
      [owner, event, deck, card, rating, next.dueAt, next.intervalDays],
    );
    if (!inserted.rowCount) return;
    await client.query(
      `INSERT INTO vokai_review_state(owner_id,deck_id,card_id,due_at,interval_days) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (owner_id,deck_id,card_id) DO UPDATE SET due_at=excluded.due_at, interval_days=excluded.interval_days`,
      [owner, deck, card, next.dueAt, next.intervalDays],
    );
    return { dueAt: next.dueAt, intervalDays: next.intervalDays };
  });
}
