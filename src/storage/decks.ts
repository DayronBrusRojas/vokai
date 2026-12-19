import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { database } from "./database.ts";
export { database };
import {
  cardSchema,
  imageSchema,
  type Card,
  type ImageAsset,
  type VisualDirection,
} from "../domain/contracts.ts";
import {
  createDeckSchema,
  studyCardSchema,
  type DeckDetail,
  type DeckInput,
  type DeckProgress,
  type GenerationPlan,
  type DeckSummary,
  type EditCard,
  type ManualCard,
  type Rating,
  type Stage,
  type StudyCard,
  type VisualResolution,
} from "../domain/decks.ts";
import { nextReview } from "../domain/review.ts";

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

type Row = {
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

function summarize(row: Row): DeckSummary {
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
  const { rows } = await database().query<Row>(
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
  } = await database().query<Row>(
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

export async function claimJob(): Promise<Job | undefined> {
  const token = randomUUID();
  const {
    rows: [row],
  } = await database()
    .query<Row>(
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

export async function getApprovedVisual(
  owner: string,
  senseId: string,
): Promise<ImageAsset | undefined> {
  try {
    const {
      rows: [row],
    } = await database().query<{ asset: unknown }>(
      "SELECT asset FROM vokai_approved_visual WHERE owner_id=$1 AND sense_id=$2",
      [owner, senseId],
    );
    if (!row) return undefined;
    const parsed = imageSchema.safeParse(row.asset);
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

export async function saveApprovedVisual(
  owner: string,
  senseId: string,
  asset: ImageAsset,
) {
  try {
    const valid = imageSchema.parse(asset);
    await database().query(
      `INSERT INTO vokai_approved_visual(owner_id, sense_id, asset, updated_at)
       VALUES ($1, $2, $3::jsonb, now())
       ON CONFLICT (owner_id, sense_id) DO UPDATE SET asset=excluded.asset, updated_at=now()`,
      [owner, senseId, JSON.stringify(valid)],
    );
  } catch {
    /* Non-fatal if migration not yet applied or schema mismatch */
  }
}

export async function inDeck<T>(
  owner: string,
  id: string,
  run: (client: import("pg").PoolClient, cards: StudyCard[]) => Promise<T>,
  allowStudyWhileGenerating = false,
) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const {
      rows: [row],
    } = await client.query<Row>(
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

function computeAudioStatus(audio?: Card["audio"]): StudyCard["audioStatus"] {
  if (!audio?.length) return "unavailable";
  const roles = new Set(audio.map((clip) => clip.role));
  if (roles.has("word") && roles.has("source") && roles.has("example")) {
    return "ready";
  }
  return "partial";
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

    const nextExamples = edit.examples?.length
      ? edit.examples
      : edit.example && edit.exampleTranslation
        ? [
            { text: edit.example, translation: edit.exampleTranslation },
            ...current.examples.slice(1),
          ]
        : current.examples;

    const nextWord = edit.originalForm ?? current.originalForm;
    const nextSourceText = edit.sourceText ?? current.evidence.text;
    const originalQuote =
      current.evidence.originalQuote ?? current.evidence.text;

    let nextPhonetics = current.phonetics;
    let nextIpaLabel = current.classification.ipa;
    if (edit.phonetics) {
      const switchedVariant =
        typeof edit.phonetics.selectedVariantIndex === "number" &&
        current.phonetics?.variants?.[edit.phonetics.selectedVariantIndex];
      nextPhonetics = {
        ipa: switchedVariant ? switchedVariant.ipa : edit.phonetics.ipa,
        kokoroIpa: switchedVariant
          ? switchedVariant.kokoroIpa
          : current.phonetics?.kokoroIpa,
        spanishApprox: switchedVariant
          ? switchedVariant.spanishApprox
          : (edit.phonetics.spanishApprox ?? current.phonetics?.spanishApprox),
        syllables: switchedVariant
          ? switchedVariant.syllables
          : (edit.phonetics.syllables ?? current.phonetics?.syllables),
        stressedSyllable: switchedVariant
          ? switchedVariant.stressedSyllable
          : current.phonetics?.stressedSyllable,
        accent: edit.phonetics.accent ?? current.phonetics?.accent ?? "en-US",
        origin: switchedVariant
          ? switchedVariant.origin
          : edit.phonetics.ipa !== current.phonetics?.ipa
            ? "estimate"
            : (current.phonetics?.origin ?? "estimate"),
        verification: switchedVariant
          ? switchedVariant.origin === "source"
            ? "verified"
            : "estimated"
          : edit.phonetics.ipa !== current.phonetics?.ipa
            ? "estimated"
            : (edit.phonetics.verification ??
              current.phonetics?.verification ??
              "estimated"),
        provenance: switchedVariant
          ? current.phonetics?.provenance
          : edit.phonetics.ipa !== current.phonetics?.ipa
            ? {
                source: "Edición manual",
                version: "user-v1",
              }
            : current.phonetics?.provenance,
        variants: current.phonetics?.variants,
        selectedVariantIndex:
          edit.phonetics.selectedVariantIndex ??
          current.phonetics?.selectedVariantIndex,
        matchedByContext: current.phonetics?.matchedByContext,
      };
      nextIpaLabel = {
        origin: "estimate",
        value: nextPhonetics.ipa,
        method: switchedVariant ? "cmudict-variant" : "user-edit",
      };
    }

    const accentChanged =
      edit.phonetics?.accent &&
      edit.phonetics.accent !== current.phonetics?.accent;
    const variantChanged =
      typeof edit.phonetics?.selectedVariantIndex === "number" &&
      edit.phonetics.selectedVariantIndex !==
        current.phonetics?.selectedVariantIndex;

    const audio = current.audio?.filter((item) => {
      if (accentChanged || variantChanged) return false;
      if (item.role === "word" && nextWord !== current.originalForm)
        return false;
      if (item.role === "source" && nextSourceText !== current.evidence.text)
        return false;
      if (item.role === "example") {
        const idx = item.exampleIndex ?? 0;
        const oldEx = current.examples[idx]?.text;
        const newEx = nextExamples[idx]?.text;
        if (!newEx || oldEx !== newEx) return false;
      }
      return true;
    });

    const payload = cardSchema.parse({
      ...current,
      lemma: edit.lemma ?? current.lemma,
      originalForm: nextWord,
      partOfSpeech: edit.partOfSpeech ?? current.partOfSpeech,
      gloss: edit.gloss ?? current.gloss,
      translation: edit.translation,
      evidence: {
        ...current.evidence,
        text: nextSourceText,
        originalQuote,
        targetOffset:
          nextSourceText === current.evidence.text &&
          nextWord === current.originalForm
            ? current.evidence.targetOffset
            : undefined,
        translation: edit.sourceTranslation,
      },
      examples: nextExamples,
      classification: {
        ...current.classification,
        ipa: nextIpaLabel,
      },
      phonetics: nextPhonetics,
      revision: current.revision + 1,
      audio,
    });

    cards[index] = studyCardSchema.parse({
      ...current,
      ...payload,
      difficulty: edit.difficulty ?? current.difficulty,
      tags: edit.tags ?? current.tags,
      audioStatus: computeAudioStatus(audio),
    });
    await client.query(
      "UPDATE vokai_deck SET cards=$3 WHERE owner_id=$1 AND id=$2",
      [owner, deck, JSON.stringify(cards)],
    );
    return cards[index];
  });
}

export async function updateCardImage(
  owner: string,
  deck: string,
  id: string,
  patch: {
    image?: ImageAsset;
    imageStatus: StudyCard["imageStatus"];
    imageResolution?: VisualResolution;
    visualCandidates?: ImageAsset[];
    visual?: VisualDirection;
  },
) {
  const updated = await inDeck(owner, deck, async (client, cards) => {
    const index = cards.findIndex((card) => card.id === id);
    const current = cards[index];
    if (!current) return undefined;
    cards[index] = studyCardSchema.parse({
      ...current,
      image: patch.image,
      imageStatus: patch.imageStatus,
      imageResolution: patch.imageResolution ?? current.imageResolution,
      visualCandidates: patch.visualCandidates ?? current.visualCandidates,
      visual: patch.visual ?? current.visual,
      revision: current.revision + 1,
    });
    await client.query(
      "UPDATE vokai_deck SET cards=$3 WHERE owner_id=$1 AND id=$2",
      [owner, deck, JSON.stringify(cards)],
    );
    return cards[index];
  });
  if (updated && patch.imageStatus === "attached" && patch.image) {
    await saveApprovedVisual(owner, updated.senseId, patch.image);
  }
  return updated;
}

export async function updateCardAudio(
  owner: string,
  deck: string,
  id: string,
  newClips: NonNullable<Card["audio"]>,
  replaceAll = false,
) {
  return inDeck(owner, deck, async (client, cards) => {
    const index = cards.findIndex((card) => card.id === id);
    const current = cards[index];
    if (!current) return undefined;
    const merged = replaceAll ? [...newClips] : [...(current.audio ?? [])];
    if (!replaceAll) {
      for (const clip of newClips) {
        const existingIndex = merged.findIndex(
          (item) =>
            item.role === clip.role &&
            (item.exampleIndex ?? 0) === (clip.exampleIndex ?? 0),
        );
        if (existingIndex >= 0) merged[existingIndex] = clip;
        else merged.push(clip);
      }
    }
    cards[index] = studyCardSchema.parse({
      ...current,
      audio: merged,
      audioStatus: computeAudioStatus(merged),
      revision: current.revision + 1,
    });
    await client.query(
      "UPDATE vokai_deck SET cards=$3 WHERE owner_id=$1 AND id=$2",
      [owner, deck, JSON.stringify(cards)],
    );
    return cards[index];
  });
}

export async function replaceCardInDeck(
  owner: string,
  deck: string,
  id: string,
  expectedRevision: number,
  buildNext: (current: StudyCard) => StudyCard,
) {
  return inDeck(owner, deck, async (client, cards) => {
    const index = cards.findIndex((card) => card.id === id);
    const current = cards[index];
    if (!current) return undefined;
    if (current.revision !== expectedRevision) return "conflict" as const;
    const next = studyCardSchema.parse({
      ...buildNext(current),
      revision: current.revision + 1,
    });
    cards[index] = next;
    await client.query(
      "UPDATE vokai_deck SET cards=$3 WHERE owner_id=$1 AND id=$2",
      [owner, deck, JSON.stringify(cards)],
    );
    return next;
  });
}

export async function deleteCard(owner: string, deck: string, id: string) {
  return inDeck(owner, deck, async (client, cards) => {
    const filtered = cards.filter((card) => card.id !== id);
    if (filtered.length === cards.length) return false;
    await client.query(
      "DELETE FROM vokai_review_event WHERE owner_id=$1 AND deck_id=$2 AND card_id=$3",
      [owner, deck, id],
    );
    await client.query(
      "DELETE FROM vokai_review_state WHERE owner_id=$1 AND deck_id=$2 AND card_id=$3",
      [owner, deck, id],
    );
    await client.query(
      "UPDATE vokai_deck SET cards=$3 WHERE owner_id=$1 AND id=$2",
      [owner, deck, JSON.stringify(filtered)],
    );
    return true;
  });
}

export async function reorderCard(
  owner: string,
  deck: string,
  id: string,
  direction: "up" | "down",
) {
  return inDeck(owner, deck, async (client, cards) => {
    const index = cards.findIndex((card) => card.id === id);
    if (index < 0) return false;
    const target = direction === "up" ? index - 1 : index + 1;
    if (target < 0 || target >= cards.length) return true;
    const copy = [...cards];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    await client.query(
      "UPDATE vokai_deck SET cards=$3 WHERE owner_id=$1 AND id=$2",
      [owner, deck, JSON.stringify(copy)],
    );
    return true;
  });
}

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

export async function addManualCard(
  owner: string,
  deck: string,
  input: ManualCard,
) {
  return inDeck(owner, deck, async (client, cards) => {
    const existing = cards.find((card) => card.id === input.id);
    if (existing) return existing;
    const unknown = { origin: "unknown" };
    const card = studyCardSchema.parse({
      ...input,
      senseId: input.id,
      evidence: {
        ...input.evidence,
        sentenceId: "manual",
        start: 0,
        originalQuote: input.evidence.text,
      },
      examples: [input.example],
      classification: {
        cefr: unknown,
        frequency: unknown,
        register: unknown,
        priority: unknown,
        ipa: unknown,
      },
      revision: 1,
      difficulty: "medium",
      tags: [],
      imageStatus: "unavailable",
      audioStatus: "unavailable",
      sourceUrl: null,
    });
    await client.query(
      "UPDATE vokai_deck SET cards=$3 WHERE owner_id=$1 AND id=$2",
      [owner, deck, JSON.stringify([...cards, card])],
    );
    return card;
  });
}

export async function moveCard(
  owner: string,
  source: string,
  target: string,
  id: string,
) {
  if (source === target) return false;
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<
      Pick<Row, "id" | "cards" | "source_url">
    >(
      "SELECT id, cards, source_url FROM vokai_deck WHERE owner_id=$1 AND id=ANY($2::uuid[]) AND stage='completed' AND target_deck_id IS NULL ORDER BY id FOR UPDATE",
      [owner, [source, target]],
    );
    const from = rows.find((row) => row.id === source);
    const to = rows.find((row) => row.id === target);
    const card = from?.cards.find((item) => item.id === id);
    if (
      !from ||
      !to ||
      !card ||
      to.cards.some((item) => item.id === id || item.senseId === card.senseId)
    ) {
      await client.query("ROLLBACK");
      return false;
    }
    await client.query(
      "UPDATE vokai_deck SET cards=CASE WHEN id=$2 THEN $4::jsonb ELSE $5::jsonb END WHERE owner_id=$1 AND id IN ($2,$3)",
      [
        owner,
        source,
        target,
        JSON.stringify(from.cards.filter((item) => item.id !== id)),
        JSON.stringify([
          ...to.cards,
          {
            ...card,
            sourceUrl:
              card.sourceUrl === undefined ? from.source_url : card.sourceUrl,
          },
        ]),
      ],
    );
    await client.query(
      "UPDATE vokai_review_state SET deck_id=$4 WHERE owner_id=$1 AND deck_id=$2 AND card_id=$3",
      [owner, source, id, target],
    );
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
