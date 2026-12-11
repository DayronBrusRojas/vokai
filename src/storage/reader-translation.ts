import { randomUUID } from "node:crypto";
import { database } from "./decks.ts";
import {
  readerSentences,
  translationBatchSize,
  translationVersion,
  type PreparedSentence,
  type ReaderSentence,
} from "../domain/reader-translation.ts";
import type { ReadingChapter, ReadingLocation } from "../domain/reading.ts";

type Scope = { owner: string; reading: string; chapter: number };

export async function recordReaderCacheEvent(
  owner: string,
  reading: string,
  joined = false,
) {
  await database().query(
    `INSERT INTO vokai_reader_metrics (owner_id,reading_id,cache_hits,joined_lookups)
     VALUES ($1,$2,$3,$4) ON CONFLICT (owner_id,reading_id) DO UPDATE SET
       cache_hits=vokai_reader_metrics.cache_hits+excluded.cache_hits,
       joined_lookups=vokai_reader_metrics.joined_lookups+excluded.joined_lookups`,
    [owner, reading, joined ? 0 : 1, joined ? 1 : 0],
  );
}

export async function readerTranslationUsage(owner: string, reading: string) {
  const {
    rows: [row],
  } = await database().query<{
    cacheHits: number;
    joinedLookups: number;
    executions: number;
    prepared: number;
    model: string | null;
  }>(
    `SELECT coalesce(m.cache_hits,0) AS "cacheHits",coalesce(m.joined_lookups,0) AS "joinedLookups",
       (SELECT count(*)::int FROM vokai_reader_translation t WHERE t.owner_id=r.owner_id
          AND t.reading_id=r.id AND t.version=$3 AND t.result IS NOT NULL) AS prepared,
       usage.executions,usage.model
     FROM vokai_reading r LEFT JOIN vokai_reader_metrics m ON m.owner_id=r.owner_id AND m.reading_id=r.id
     CROSS JOIN LATERAL (
       SELECT count(*)::int AS executions,string_agg(DISTINCT e.model,', ') AS model
       FROM vokai_agent_execution e WHERE e.owner_id=r.owner_id AND (
         e.reading_id=r.id OR e.analysis_id=r.analysis_id OR EXISTS (
           SELECT 1 FROM vokai_reader_lookup l WHERE l.owner_id=r.owner_id AND l.reading_id=r.id AND l.id=e.lookup_id
         )
       )
     ) usage
     WHERE r.owner_id=$1 AND r.id=$2`,
    [owner, reading, translationVersion],
  );
  return row;
}

function keys(scope: Scope) {
  return [scope.owner, scope.reading, scope.chapter, translationVersion];
}

export async function readPreparedSentence(
  scope: Scope,
  where: ReadingLocation,
) {
  const {
    rows: [row],
  } = await database().query<{
    paragraph: number;
    start: number;
    text: string;
    result: PreparedSentence;
  }>(
    `SELECT paragraph, start_offset AS start, source_text AS text, result
     FROM vokai_reader_translation
     WHERE owner_id=$1 AND reading_id=$2 AND chapter=$3 AND version=$4
       AND paragraph=$5 AND start_offset<=$6
       AND result IS NOT NULL ORDER BY start_offset DESC LIMIT 1`,
    [...keys(scope), where.paragraph, where.start],
  );
  if (row && row.start + row.text.length >= where.end) return row;
}

export async function claimReaderTranslations(
  scope: Scope,
  paragraph: number,
  offset?: number,
) {
  const {
    rows: [reading],
  } = await database().query<{ chapter: ReadingChapter | null }>(
    "SELECT chapters->$3::int AS chapter FROM vokai_reading WHERE owner_id=$1 AND id=$2",
    [scope.owner, scope.reading, scope.chapter],
  );
  const paragraphs = reading?.chapter?.paragraphs;
  if (!paragraphs?.[paragraph]) return;
  const all = paragraphs.flatMap(readerSentences);
  const candidates =
    offset === undefined
      ? all.filter(
          (sentence) =>
            sentence.paragraph >= paragraph &&
            sentence.paragraph < paragraph + 14,
        )
      : all.filter(
          (sentence) =>
            sentence.paragraph === paragraph &&
            sentence.start <= offset &&
            offset < sentence.start + sentence.text.length,
        );
  const token = randomUUID();
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended($1, 12))",
      [scope.owner],
    );
    const {
      rows: [state],
    } = await client.query<{ prepared: number; pending: boolean }>(
      `SELECT count(*) FILTER (WHERE reading_id=$2 AND chapter=$3 AND version=$4 AND result IS NOT NULL)::int AS prepared,
       coalesce(bool_or(result IS NULL AND lease_until>now()),false) AS pending
       FROM vokai_reader_translation WHERE owner_id=$1`,
      keys(scope),
    );
    let sentences: ReaderSentence[] = [];
    if (candidates.length && (offset !== undefined || !state.pending)) {
      const { rows } = await client.query<ReaderSentence>(
        `WITH input AS (
          SELECT * FROM jsonb_to_recordset($5::jsonb) AS s(paragraph integer,start integer,text text)
        ), picked AS (
          SELECT i.* FROM input i WHERE NOT EXISTS (
            SELECT 1 FROM vokai_reader_translation t
            WHERE t.owner_id=$1 AND t.reading_id=$2 AND t.chapter=$3 AND t.version=$4
              AND t.paragraph=i.paragraph AND t.start_offset=i.start AND t.source_text=i.text
              AND (t.result IS NOT NULL OR t.lease_until>now())
          ) ORDER BY paragraph,start LIMIT $6
        )
        INSERT INTO vokai_reader_translation(owner_id,reading_id,chapter,version,paragraph,start_offset,source_text,lease_token,lease_until)
        SELECT $1,$2,$3,$4,paragraph,start,text,$7,now()+interval '35 seconds' FROM picked
        ON CONFLICT(owner_id,reading_id,chapter,paragraph,start_offset,version) DO UPDATE
          SET lease_token=excluded.lease_token,lease_until=excluded.lease_until,source_text=excluded.source_text,result=NULL
        RETURNING paragraph,start_offset AS start,source_text AS text`,
        [
          ...keys(scope),
          JSON.stringify(candidates),
          translationBatchSize,
          token,
        ],
      );
      sentences = rows.sort(
        (a, b) => a.paragraph - b.paragraph || a.start - b.start,
      );
    }
    await client.query("COMMIT");
    return {
      token,
      sentences,
      prepared: state.prepared,
      total: all.length,
      pending: state.pending,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function finishReaderTranslations(
  scope: Scope,
  token: string,
  results: { paragraph: number; start: number; result: PreparedSentence }[],
  background = false,
) {
  const {
    rows: [row],
  } = await database().query<{ saved: number }>(
    `WITH input AS (
       SELECT * FROM jsonb_to_recordset($6::jsonb) AS r(paragraph integer,start integer,result jsonb)
     ), updated AS (
       UPDATE vokai_reader_translation t
       SET result=(SELECT i.result FROM input i WHERE i.paragraph=t.paragraph AND i.start=t.start_offset),
           prepared_in_background=CASE WHEN EXISTS (
             SELECT 1 FROM input i WHERE i.paragraph=t.paragraph AND i.start=t.start_offset
           ) THEN $7::boolean END,
           lease_token=NULL,lease_until=NULL
       WHERE owner_id=$1 AND reading_id=$2 AND chapter=$3 AND version=$4 AND lease_token=$5
       RETURNING result
     ) SELECT count(result)::int AS saved FROM updated`,
    [...keys(scope), token, JSON.stringify(results), background],
  );
  return row.saved;
}
