import { setTimeout as delay } from "node:timers/promises";
import type { PoolClient } from "pg";
import type { Card } from "../../domain/contracts.ts";
import type {
  DeckInput,
  DeckProgress,
  GenerationPlan,
  Stage,
  StudyCard,
} from "../../domain/decks.ts";
import { database } from "../database.ts";

export type DeckRow = {
  id: string;
  owner_id: string;
  input: DeckInput;
  stage: Stage;
  generation_plan?: GenerationPlan | null;
  progress: DeckProgress;
  cards: StudyCard[];
  source_url: string | null;
  reading_title?: string;
  reading_id?: string;
  last_reviewed_at?: Date;
  error: string | null;
  error_kind?: string | null;
  due_ids: string[];
  new_ids: string[];
  learning_count: number;
  review_count: number;
  review_states: Record<string, number>;
  description: string;
  target_deck_id: string | null;
  created_at: Date;
};

export type Job = {
  ownerId: string;
  id: string;
  input: DeckInput;
  token: string;
  existingCards: StudyCard[];
  sourceUrl: string | null;
  targetDeckId?: string | null;
  plan?: GenerationPlan;
  previousMetrics?: DeckProgress["metrics"];
  retryCandidates?: string[];
};

export function isTransientDeckStorageError(error: unknown) {
  if (!(error instanceof Error)) return false;
  const code = (error as NodeJS.ErrnoException).code ?? "";
  return (
    /^(08\w{3}|57P0[123]|40001|40P01|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EPIPE)$/.test(
      code,
    ) ||
    /connection terminated|timeout exceeded when trying to connect|query read timeout/i.test(
      error.message,
    )
  );
}

export async function writeDeckCheckpoint(
  query: string,
  parameters: unknown[],
) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await database().query(query, parameters);
    } catch (error) {
      if (attempt >= 2 || !isTransientDeckStorageError(error)) throw error;
      await delay(250 * (attempt + 1));
    }
  }
}

export async function inDeck<T>(
  owner: string,
  id: string,
  run: (client: PoolClient, cards: StudyCard[]) => Promise<T>,
  allowStudyWhileGenerating = false,
) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const {
      rows: [row],
    } = await client.query<DeckRow>(
      `SELECT cards FROM vokai_deck WHERE owner_id=$1 AND id=$2
       AND (stage='completed' OR ($3 AND target_deck_id IS NULL)) FOR UPDATE`,
      [owner, id, allowStudyWhileGenerating],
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

export function computeAudioStatus(
  audio?: Card["audio"],
): StudyCard["audioStatus"] {
  if (!audio?.length) return "unavailable";
  const roles = new Set(audio.map((clip) => clip.role));
  if (roles.has("word") && roles.has("source") && roles.has("example")) {
    return "ready";
  }
  return "partial";
}
