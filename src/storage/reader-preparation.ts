import { randomUUID } from "node:crypto";
import type { VoiceId } from "../domain/decks.ts";
import type { ReaderResolution } from "../domain/reading.ts";
import { database } from "./decks.ts";

type SavedTerm = {
  owner_id: string;
  reading_id: string;
  lookup_id: string;
  form: string;
  quote: string;
  target_offset: number;
  meaning: string;
  resolution: ReaderResolution;
};

export async function readerPreparationStatus(owner: string, reading: string) {
  const { rows } = await database().query<{
    id: string;
    prepared: boolean;
    audio: boolean;
  }>(
    `SELECT l.id, s.prepared_entry IS NOT NULL AS prepared, l.audio_key IS NOT NULL AS audio
     FROM vokai_reading_selection s JOIN vokai_reader_lookup l ON l.owner_id=s.owner_id AND l.id=s.lookup_id
     WHERE s.owner_id=$1 AND s.reading_id=$2 AND (s.prepared_entry IS NOT NULL OR l.audio_key IS NOT NULL)`,
    [owner, reading],
  );
  return rows;
}

export async function claimSavedTerms() {
  const token = randomUUID();
  const { rows } = await database().query<SavedTerm>(
    `WITH eligible AS (
       SELECT s.owner_id,s.reading_id,s.sense_key FROM vokai_reading_selection s
       WHERE s.prep_after<=now() AND s.prepared_entry IS NULL
         AND (s.prep_after < now()-interval '24 seconds' OR (
           SELECT count(*) FROM vokai_reading_selection batch
           WHERE batch.owner_id=s.owner_id AND batch.reading_id=s.reading_id
             AND batch.prep_after<=now() AND batch.prepared_entry IS NULL
         ) >= 3)
       ORDER BY s.prep_after LIMIT 1
     ), picked AS (
       SELECT s.owner_id,s.reading_id,s.sense_key FROM vokai_reading_selection s
       JOIN eligible e USING(owner_id,reading_id)
       WHERE s.prep_after<=now() AND s.prepared_entry IS NULL
       ORDER BY s.prep_after LIMIT 6 FOR UPDATE OF s SKIP LOCKED
     ), leased AS (
       UPDATE vokai_reading_selection s SET prep_token=$1, prep_after=now()+interval '45 seconds'
       FROM picked p WHERE s.owner_id=p.owner_id AND s.reading_id=p.reading_id AND s.sense_key=p.sense_key
       RETURNING s.*
     )
     SELECT s.owner_id,s.reading_id,s.lookup_id,s.meaning,l.form,l.quote,l.resolution,
            l.start_offset-l.quote_offset AS target_offset
     FROM leased s JOIN vokai_reader_lookup l ON l.owner_id=s.owner_id AND l.id=s.lookup_id
     ORDER BY s.created_at,s.lookup_id`,
    [token],
  );
  return { token, terms: rows };
}

export async function finishSavedTerms(
  token: string,
  entries: { id: string; entry: Record<string, unknown> }[],
  retryLater = false,
) {
  await database().query(
    `WITH input AS (
       SELECT * FROM jsonb_to_recordset($2::jsonb) AS e(id uuid,entry jsonb)
     )
     UPDATE vokai_reading_selection s
     SET prepared_entry=(SELECT e.entry FROM input e WHERE e.id=s.lookup_id),
         prep_token=NULL,
         prep_after=CASE WHEN $3 AND created_at>now()-interval '3 minutes'
           THEN now()+interval '30 seconds' END
     WHERE prep_token=$1`,
    [token, JSON.stringify(entries), retryLater],
  );
}

export async function enqueueReaderAudio(
  owner: string,
  reading: string,
  term: string,
  voice: VoiceId,
) {
  await database().query(
    `UPDATE vokai_reader_lookup
     SET audio_requested_at=now(),audio_priority=true,audio_failed=false,
         audio_variants=CASE WHEN audio_key IS NULL THEN audio_variants ELSE audio_variants || jsonb_build_object(audio_voice,audio_key) END,
         audio_voice=$4, audio_key=NULL,audio_token=NULL,audio_after=NULL
     WHERE owner_id=$1 AND reading_id=$2 AND id=$3 AND resolution IS NOT NULL
       AND (audio_token IS NULL OR audio_after<=now())
       AND ((audio_voice=$4 AND audio_key IS NULL AND NOT audio_failed AND NOT audio_priority)
         OR (audio_voice<>$4 AND NOT (audio_variants ? $4)))`,
    [owner, reading, term, voice],
  );
}

export async function claimReaderAudio() {
  const token = randomUUID();
  const {
    rows: [word],
  } = await database().query<{
    owner_id: string;
    id: string;
    form: string;
    quote: string;
    start_offset: number;
    quote_offset: number;
    resolution: ReaderResolution;
    audio_priority: boolean;
    audio_voice: VoiceId;
  }>(
    `WITH picked AS (
       SELECT l.owner_id,l.id FROM vokai_reader_lookup l
       WHERE l.audio_requested_at IS NOT NULL AND l.audio_key IS NULL AND NOT l.audio_failed
         AND (l.audio_after IS NULL OR l.audio_after<=now())
         AND (l.audio_priority OR EXISTS (
           SELECT 1 FROM vokai_reading_selection s WHERE s.owner_id=l.owner_id AND s.lookup_id=l.id
         ))
       ORDER BY l.audio_priority DESC,l.audio_requested_at LIMIT 1 FOR UPDATE SKIP LOCKED
     )
     UPDATE vokai_reader_lookup l SET audio_token=$1,audio_after=now()+interval '50 seconds'
     FROM picked p WHERE l.owner_id=p.owner_id AND l.id=p.id RETURNING l.*`,
    [token],
  );
  return word && { ...word, token };
}

export async function finishReaderAudio(
  token: string,
  key?: string,
  retry = false,
  cacheHit?: boolean,
) {
  await database().query(
    `UPDATE vokai_reader_lookup
     SET audio_key=$2::text,audio_failed=($2::text IS NULL AND NOT $3::boolean),audio_token=NULL,audio_after=NULL,
         audio_cache_hit=CASE WHEN $2::text IS NOT NULL THEN $4::boolean END
     WHERE audio_token=$1`,
    [token, key ?? null, retry, cacheHit ?? null],
  );
}
