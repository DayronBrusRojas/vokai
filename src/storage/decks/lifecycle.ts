import type { DeckInput } from "../../domain/decks.ts";
import { database } from "../database.ts";

export async function createEmptyDeck(
  owner: string,
  id: string,
  title: string,
  voice: DeckInput["voice"],
) {
  await database().query(
    "INSERT INTO vokai_deck(owner_id,id,input,stage) VALUES ($1,$2,$3,'completed') ON CONFLICT (owner_id,id) DO NOTHING",
    [
      owner,
      id,
      JSON.stringify({
        requestId: id,
        title,
        level: "B1",
        voice,
        speed: 1,
      }),
    ],
  );
  return id;
}

export async function editDeckDetails(
  owner: string,
  id: string,
  title: string,
  description: string,
) {
  const result = await database().query(
    "UPDATE vokai_deck SET input=jsonb_set(input,'{title}',to_jsonb($3::text)), description=$4 WHERE owner_id=$1 AND id=$2 AND stage='completed'",
    [owner, id, title, description],
  );
  return Boolean(result.rowCount);
}

export async function enqueue(
  owner: string,
  input: DeckInput,
  targetDeckId: string | null = null,
) {
  const result = await database().query(
    `WITH added AS (
      INSERT INTO vokai_deck(owner_id,id,input,target_deck_id)
      SELECT $1,$2,$3,$4::uuid
      WHERE $4::uuid IS NULL OR EXISTS (
        SELECT 1 FROM vokai_deck WHERE owner_id=$1 AND id=$4 AND stage='completed' AND target_deck_id IS NULL
      )
      ON CONFLICT (owner_id,id) DO NOTHING RETURNING id
    ) SELECT id FROM added UNION ALL
      SELECT id FROM vokai_deck WHERE owner_id=$1 AND id=$2 AND target_deck_id IS NOT DISTINCT FROM $4::uuid`,
    [owner, input.requestId, JSON.stringify(input), targetDeckId],
  );
  if (result.rows[0]) return result.rows[0].id as string;
  const retry = await database().query<{ id: string }>(
    "SELECT id FROM vokai_deck WHERE owner_id=$1 AND id=$2 AND target_deck_id IS NOT DISTINCT FROM $3::uuid",
    [owner, input.requestId, targetDeckId],
  );
  return retry.rows[0]?.id;
}

export async function deleteDeck(owner: string, id: string) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "DELETE FROM vokai_review_event WHERE owner_id=$1 AND deck_id=$2",
      [owner, id],
    );
    await client.query(
      "DELETE FROM vokai_review_state WHERE owner_id=$1 AND deck_id=$2",
      [owner, id],
    );
    const deleted = await client.query(
      "DELETE FROM vokai_deck WHERE owner_id=$1 AND id=$2",
      [owner, id],
    );
    await client.query(
      `UPDATE vokai_reading r SET deck_id=(
        SELECT link.deck_id FROM vokai_reading_deck_link link
        WHERE link.owner_id=r.owner_id AND link.reading_id=r.id ORDER BY link.created_at,link.deck_id LIMIT 1
      ) WHERE r.owner_id=$1 AND r.deck_id=$2`,
      [owner, id],
    );
    await client.query("COMMIT");
    return Boolean(deleted.rowCount);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function retryDeck(owner: string, id: string, failedOnly = false) {
  return Boolean(
    (
      await database().query(
        `UPDATE vokai_deck SET stage='queued', error=NULL, error_kind=NULL,
          progress=CASE WHEN $3 THEN jsonb_set(progress,'{retryCandidates}',coalesce(progress->'metrics'->'failedCandidateKeys','[]'::jsonb)) ELSE progress END
         WHERE owner_id=$1 AND id=$2 AND (
           (NOT $3 AND stage IN ('error','paused')) OR
           ($3 AND stage='completed' AND target_deck_id IS NULL AND generation_plan IS NOT NULL
             AND (
               jsonb_array_length(coalesce(progress->'metrics'->'failedCandidateKeys','[]'::jsonb))>0
               OR EXISTS (
                 SELECT 1 FROM jsonb_array_elements(cards) card
                 WHERE (
                   card->'mediaCheckpoint'->>'audio' = 'false'
                   AND coalesce(card->'mediaCheckpoint'->'audioRecovery'->>'state', 'pending') IN ('pending','partial','retryable_failure')
                   AND coalesce((card->'mediaCheckpoint'->'audioRecovery'->>'attempts')::int, 0) < coalesce((card->'mediaCheckpoint'->'audioRecovery'->>'maxAttempts')::int, 3)
                 ) OR (
                   card->'mediaCheckpoint'->>'image' = 'false'
                   AND coalesce(card->'mediaCheckpoint'->'imageRecovery'->>'state', 'pending') IN ('pending','retryable_failure')
                   AND coalesce((card->'mediaCheckpoint'->'imageRecovery'->>'attempts')::int, 0) < coalesce((card->'mediaCheckpoint'->'imageRecovery'->>'maxAttempts')::int, 3)
                 ) OR (
                   card->'mediaCheckpoint'->>'audio' = 'true'
                   AND NOT (card->'mediaCheckpoint' ? 'audioRecovery')
                   AND card->>'audioStatus' = 'partial'
                   AND jsonb_array_length(coalesce(card->'audio', '[]'::jsonb)) < 3
                 )
               )
             ))
         )`,
        [owner, id, failedOnly],
      )
    ).rowCount,
  );
}

export async function pauseDeck(owner: string, id: string, cancel = false) {
  const stage = cancel ? "cancelled" : "paused";
  const updated = await database().query(
    `UPDATE vokai_deck SET stage=$3, error=CASE WHEN $3='paused' THEN 'Pausa manual. Las tarjetas validadas siguen disponibles.' ELSE NULL END,
     lease_token=NULL, lease_until=NULL
     WHERE owner_id=$1 AND id=$2 AND stage NOT IN ('completed','error','cancelled')
     RETURNING id`,
    [owner, id, stage],
  );
  return Boolean(updated.rowCount);
}
