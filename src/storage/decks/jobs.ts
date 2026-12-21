import { randomUUID } from "node:crypto";
import {
  createDeckSchema,
  type DeckProgress,
  type GenerationPlan,
  type Stage,
  type StudyCard,
} from "../../domain/decks.ts";
import { database } from "../database.ts";
import { writeDeckCheckpoint, type DeckRow, type Job } from "./types.ts";

export async function claimJob(): Promise<Job | undefined> {
  const token = randomUUID();
  const {
    rows: [row],
  } = await database()
    .query<DeckRow>(
      `WITH next AS (SELECT owner_id,id FROM vokai_deck candidate
      WHERE stage='queued' OR (lease_until < now() AND stage NOT IN ('completed','error','paused','cancelled'))
      OR (stage='completed' AND target_deck_id IS NULL AND generation_plan IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM vokai_deck active WHERE active.owner_id=candidate.owner_id
          AND active.stage NOT IN ('completed','error','paused','cancelled'))
        AND EXISTS (
          SELECT 1 FROM jsonb_array_elements(cards) card
          CROSS JOIN LATERAL (VALUES (card->'mediaCheckpoint'->'audioRecovery'),
                                     (card->'mediaCheckpoint'->'imageRecovery')) r(recovery)
          WHERE recovery->>'state' IN ('partial','retryable_failure','pending')
            AND (recovery->>'attempts')::int < coalesce((recovery->>'maxAttempts')::int,3)
            AND (recovery->>'nextRetryAt')::timestamptz <= now()
        ))
      ORDER BY (stage='completed'),created_at FOR UPDATE SKIP LOCKED LIMIT 1)
      UPDATE vokai_deck d SET stage='extracting',
      progress=CASE WHEN d.stage='completed' THEN jsonb_set(d.progress,'{retryCandidates}','[]'::jsonb) ELSE d.progress END, lease_token=$1, lease_until=now() + interval '3 minutes'
      FROM next WHERE d.owner_id=next.owner_id AND d.id=next.id RETURNING d.*`,
      [token],
    )
    .catch((error) => {
      // A concurrent claim or enqueue can win the owner’s single active slot.
      if (
        error.code === "23505" &&
        error.constraint === "vokai_one_active_per_owner"
      )
        return { rows: [] };
      throw error;
    });
  if (!row) return undefined;
  const existingCards = Array.isArray(row.cards) ? row.cards : [];
  return {
    ownerId: row.owner_id,
    id: row.id,
    input: createDeckSchema.parse(row.input),
    token,
    existingCards,
    sourceUrl: row.source_url ?? null,
    targetDeckId: row.target_deck_id,
    plan: row.generation_plan ?? undefined,
    previousMetrics: row.progress.metrics,
    retryCandidates: row.progress.retryCandidates,
  };
}

export async function saveGenerationPlan(job: Job, plan: GenerationPlan) {
  const result = await writeDeckCheckpoint(
    "UPDATE vokai_deck SET generation_plan=$4 WHERE owner_id=$1 AND id=$2 AND lease_token=$3",
    [job.ownerId, job.id, job.token, JSON.stringify(plan)],
  );
  if (!result.rowCount) throw new Error("Job lease expired");
}

export async function pauseLeasedJob(
  job: Job,
  reason: string,
  errorKind?: string,
) {
  await database().query(
    "UPDATE vokai_deck SET stage='paused',error=$4,error_kind=$5,lease_token=NULL,lease_until=NULL WHERE owner_id=$1 AND id=$2 AND lease_token=$3",
    [job.ownerId, job.id, job.token, reason, errorKind ?? null],
  );
}

export async function requeueLeasedJob(job: Job) {
  await database().query(
    "UPDATE vokai_deck SET stage='queued',lease_token=NULL,lease_until=NULL WHERE owner_id=$1 AND id=$2 AND lease_token=$3",
    [job.ownerId, job.id, job.token],
  );
}

export async function touchJob(
  job: Job,
  stage?: Stage,
  progress?: DeckProgress,
  cards?: StudyCard[],
  sourceUrl?: string | null,
) {
  const result = await writeDeckCheckpoint(
    `UPDATE vokai_deck
     SET stage=coalesce($4,stage),
         progress=coalesce($5::jsonb,progress),
         cards=coalesce($6::jsonb,cards),
         source_url=coalesce($7,source_url),
         lease_until=now() + interval '3 minutes'
     WHERE owner_id=$1 AND id=$2 AND lease_token=$3`,
    [
      job.ownerId,
      job.id,
      job.token,
      stage ?? null,
      progress ? JSON.stringify(progress) : null,
      cards ? JSON.stringify(cards) : null,
      sourceUrl === undefined ? null : sourceUrl,
    ],
  );
  if (!result.rowCount) throw new Error("Job lease expired");
}

export async function checkpointCardMedia(
  job: Job,
  medium: "images" | "audio",
  progress: DeckProgress,
  card: StudyCard,
) {
  const key = medium === "images" ? "image" : "audio";
  const recoveryKey = medium === "images" ? "imageRecovery" : "audioRecovery";
  const completed = card.mediaCheckpoint?.[key] ?? false;
  const recovery = card.mediaCheckpoint?.[recoveryKey] ?? null;
  const fields =
    medium === "images"
      ? {
          image: card.image ?? null,
          imageStatus: card.imageStatus,
          imageResolution: card.imageResolution,
          visualCandidates: card.visualCandidates,
        }
      : { audio: card.audio, audioStatus: card.audioStatus };
  const result = await writeDeckCheckpoint(
    `UPDATE vokai_deck d SET stage=$4, progress=$5::jsonb, lease_until=now()+interval '3 minutes',
     cards=jsonb_set(d.cards, ARRAY[item.ordinal::text],
       (CASE WHEN ($7::jsonb->'image')='null'::jsonb THEN item.card-'image' ELSE item.card END) || jsonb_strip_nulls($7::jsonb) ||
       jsonb_build_object(
         'mediaCheckpoint',
         (CASE
           WHEN $11::jsonb IS NULL THEN coalesce(item.card->'mediaCheckpoint','{}'::jsonb) - $10::text
           ELSE coalesce(item.card->'mediaCheckpoint','{}'::jsonb) || jsonb_build_object($10::text, $11::jsonb)
         END) || jsonb_build_object($8::text, $9::boolean)
       ), false)
     FROM (
       SELECT (ordinality-1) AS ordinal, element AS card FROM vokai_deck x
       CROSS JOIN LATERAL jsonb_array_elements(x.cards) WITH ORDINALITY AS items(element,ordinality)
       WHERE x.owner_id=$1 AND x.id=$2 AND x.lease_token=$3 AND element->>'id'=$6
     ) item WHERE d.owner_id=$1 AND d.id=$2 AND d.lease_token=$3`,
    [
      job.ownerId,
      job.id,
      job.token,
      medium,
      JSON.stringify(progress),
      card.id,
      JSON.stringify(fields),
      key,
      completed,
      recoveryKey,
      recovery ? JSON.stringify(recovery) : null,
    ],
  );
  if (!result.rowCount) throw new Error("Job lease expired");
}

export async function finishJob(
  job: Job,
  result:
    | { cards: StudyCard[]; sourceUrl: string | null; progress?: DeckProgress }
    | {
        error: string;
        errorKind?: string;
        progress?: DeckProgress;
        cards?: StudyCard[];
      },
) {
  const failure = "error" in result;
  // Append jobs publish once, after each resource has reached a terminal state.
  const retryTimes =
    !failure && job.targetDeckId
      ? result.cards.flatMap((card) =>
          [
            card.mediaCheckpoint?.audioRecovery,
            card.mediaCheckpoint?.imageRecovery,
          ].flatMap((entry) =>
            entry?.nextRetryAt &&
            ["partial", "retryable_failure", "pending"].includes(entry.state) &&
            entry.attempts < (entry.maxAttempts ?? 3)
              ? [Date.parse(entry.nextRetryAt)]
              : [],
          ),
        )
      : [];
  const resumeAt = retryTimes.length ? new Date(Math.min(...retryTimes)) : null;
  await writeDeckCheckpoint(
    `WITH job AS (
       SELECT target_deck_id FROM vokai_deck
       WHERE owner_id=$1 AND id=$2 AND lease_token=$3 FOR UPDATE
     ), appended AS (
       UPDATE vokai_deck d SET cards=d.cards || coalesce((
         SELECT jsonb_agg(card || jsonb_build_object('sourceUrl', $7::text) ORDER BY ordinal)
         FROM jsonb_array_elements($6::jsonb) WITH ORDINALITY AS batch(card, ordinal)
         WHERE NOT EXISTS (
           SELECT 1 FROM jsonb_array_elements(d.cards) existing
           WHERE CASE WHEN existing->'readingReference' ? 'senseKey' AND card->'readingReference' ? 'senseKey'
             THEN existing->'readingReference'->>'senseKey'=card->'readingReference'->>'senseKey'
             ELSE existing->>'senseId'=card->>'senseId' END
         )
       ), '[]'::jsonb)
       FROM job WHERE $4='completed' AND d.owner_id=$1 AND d.id=job.target_deck_id AND d.stage='completed'
       RETURNING d.id
     )
     UPDATE vokai_deck
     SET stage=CASE WHEN $4='completed' AND job.target_deck_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM appended) THEN 'error' ELSE $4 END,
         error=CASE WHEN $4='completed' AND job.target_deck_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM appended) THEN 'El mazo de destino ya no está disponible.' ELSE $5 END,
         error_kind=CASE WHEN $4='completed' AND job.target_deck_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM appended) THEN 'unavailable' ELSE $9 END,
         cards=coalesce($6::jsonb,cards),
         source_url=coalesce($7,source_url),
         progress=coalesce($8::jsonb,progress),
         lease_token=NULL,
         lease_until=$10::timestamptz
     FROM job WHERE owner_id=$1 AND id=$2 AND lease_token=$3`,
    [
      job.ownerId,
      job.id,
      job.token,
      failure ? "error" : resumeAt ? "saving" : "completed",
      failure ? result.error : null,
      result.cards ? JSON.stringify(result.cards) : null,
      failure ? null : result.sourceUrl,
      result.progress ? JSON.stringify(result.progress) : null,
      failure ? (result.errorKind ?? null) : null,
      resumeAt,
    ],
  );
}
