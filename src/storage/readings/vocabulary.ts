import { pronunciationList } from "../../domain/pronunciation.ts";
import { randomUUID } from "node:crypto";
import type { StudyCard, VoiceId } from "../../domain/decks.ts";
import {
  cardMatchesReadingSense,
  contextualSenseKey,
  lemmaKey,
  readingCitation,
  type ReaderResolution,
  type ReadingLocation,
  type ReadingTerm,
} from "../../domain/reading.ts";
import { database } from "../decks.ts";
import { getChapter } from "./records.ts";

export function matchesLookup(
  card: StudyCard,
  lookup: LookupRow,
  readingId: string,
) {
  return Boolean(
    lookup.resolution &&
    cardMatchesReadingSense(card, {
      resolution: lookup.resolution,
      senseKey: lookup.resolution.senseKey,
      readingId,
      chapter: lookup.chapter,
      paragraph: lookup.paragraph,
      offset: lookup.start_offset,
    }),
  );
}
export async function getKnownReadingSenses(owner: string) {
  const { rows } = await database().query<{ sense_key: string }>(
    "SELECT sense_key FROM vokai_personal_vocabulary WHERE owner_id=$1 AND status='known'",
    [owner],
  );
  return new Set(rows.map((row) => row.sense_key));
}

export type LookupRow = {
  id: string;
  chapter: number;
  paragraph: number;
  start_offset: number;
  end_offset: number;
  form: string;
  quote: string;
  quote_offset: number;
  resolution: (ReaderResolution & { senseKey: string; ipa?: string }) | null;
  audio_key: string | null;
  audio_voice: VoiceId;
  audio_variants: Partial<Record<VoiceId, string>>;
  audio_failed?: boolean;
  audio_priority?: boolean;
  audio_requested_at?: Date;
  prepared?: boolean;
  prepared_entry?: Record<string, unknown>;
  status?: ReadingTerm["status"];
  meaning?: string;
  saved_occurrence?: boolean;
  lease_token?: string;
  lease_until?: Date;
};
export function termRow(row: LookupRow): ReadingTerm {
  return {
    id: row.id,
    chapter: row.chapter,
    paragraph: row.paragraph,
    start: row.start_offset,
    end: row.end_offset,
    form: row.form,
    quote: row.quote,
    offset: row.quote_offset,
    resolution: row.resolution ?? undefined,
    ipa: row.resolution?.ipa,
    pronunciations: row.resolution ? pronunciationList(row.form) : undefined,
    status: row.status ?? "consulted",
    meaning: row.meaning,
    audio: Boolean(row.audio_key),
    prepared: row.prepared,
    senseKey: row.resolution?.senseKey,
    savedOccurrence: row.saved_occurrence,
  };
}

export async function claimReadingLookup(
  owner: string,
  id: string,
  where: ReadingLocation,
  forceRefresh = false,
) {
  const chapter = await getChapter(owner, id, where.chapter);
  const paragraph = chapter?.paragraphs[where.paragraph];
  const citation =
    paragraph && readingCitation(paragraph, where.start, where.end);
  if (!citation) return;
  const token = randomUUID();
  const {
    rows: [claimed],
  } = await database().query<LookupRow>(
    `INSERT INTO vokai_reader_lookup(owner_id,reading_id,id,chapter,paragraph,start_offset,end_offset,form,quote,quote_offset,lease_until,lease_token)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now()+interval '40 seconds',$11)
    ON CONFLICT(owner_id,reading_id,chapter,paragraph,start_offset,end_offset) DO UPDATE SET lease_until=excluded.lease_until,lease_token=excluded.lease_token
    WHERE ($12::boolean OR vokai_reader_lookup.resolution IS NULL) AND coalesce(vokai_reader_lookup.lease_until,'-infinity')<now()
    RETURNING *`,
    [
      owner,
      id,
      randomUUID(),
      where.chapter,
      where.paragraph,
      where.start,
      where.end,
      citation.form,
      citation.quote,
      citation.offset,
      token,
      forceRefresh,
    ],
  );
  if (claimed) return { term: termRow(claimed), token };
  const {
    rows: [cached],
  } = await database().query<LookupRow>(
    `SELECT l.*,s.meaning,s.lookup_id=l.id AS saved_occurrence,s.prepared_entry IS NOT NULL AS prepared,CASE WHEN v.status='known' THEN 'known' WHEN s.lookup_id IS NOT NULL THEN 'saved' ELSE 'consulted' END AS status
    FROM vokai_reader_lookup l LEFT JOIN vokai_reading_selection s ON s.owner_id=l.owner_id AND s.reading_id=l.reading_id AND s.sense_key=l.resolution->>'senseKey'
    LEFT JOIN vokai_personal_vocabulary v ON v.owner_id=l.owner_id AND v.sense_key=l.resolution->>'senseKey'
    WHERE l.owner_id=$1 AND l.reading_id=$2 AND l.chapter=$3 AND l.paragraph=$4 AND l.start_offset=$5 AND l.end_offset=$6`,
    [owner, id, where.chapter, where.paragraph, where.start, where.end],
  );
  return (
    cached && {
      term: { ...termRow(cached), cached: Boolean(cached.resolution) },
    }
  );
}

export async function finishReadingLookup(
  owner: string,
  id: string,
  token: string,
  resolution?: ReaderResolution,
  ipa?: string,
) {
  let senseKey: string | undefined;
  if (resolution) {
    const {
      rows: [compatible],
    } = await database().query<{ key: string }>(
      `SELECT resolution->>'senseKey' AS key FROM vokai_reader_lookup
       WHERE owner_id=$1 AND lower(resolution->>'lemma')=lower($2) AND resolution->>'partOfSpeech'=$3
         AND lower(trim(resolution->>'gloss'))=lower(trim($4)) AND resolution ? 'senseKey'
       ORDER BY created_at,id LIMIT 1`,
      [owner, resolution.lemma, resolution.partOfSpeech, resolution.gloss],
    );
    senseKey = compatible?.key ?? contextualSenseKey(resolution);
  }
  const {
    rows: [row],
  } = await database().query<LookupRow>(
    `UPDATE vokai_reader_lookup SET resolution=$4,lease_token=NULL,lease_until=NULL WHERE owner_id=$1 AND id=$2 AND lease_token=$3 RETURNING *`,
    [
      owner,
      id,
      token,
      resolution
        ? JSON.stringify({
            ...resolution,
            senseKey,
            ipa,
          })
        : null,
    ],
  );
  return row && termRow(row);
}

export async function lookupForAudio(
  owner: string,
  reading: string,
  id: string,
) {
  const {
    rows: [row],
  } = await database().query<LookupRow>(
    "SELECT * FROM vokai_reader_lookup WHERE owner_id=$1 AND reading_id=$2 AND id=$3 AND resolution IS NOT NULL",
    [owner, reading, id],
  );
  return row;
}

export async function updateReadingTerm(
  owner: string,
  reading: string,
  id: string,
  action: "save" | "known" | "remove",
  meaning?: string,
  voice?: VoiceId,
) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const {
      rows: [row],
    } = await client.query<LookupRow>(
      "SELECT * FROM vokai_reader_lookup WHERE owner_id=$1 AND reading_id=$2 AND id=$3 AND resolution IS NOT NULL FOR UPDATE",
      [owner, reading, id],
    );
    if (!row?.resolution) {
      await client.query("ROLLBACK");
      return;
    }
    const resolution = row.resolution;
    const key = resolution.senseKey;
    type Selection = {
      meaning: string;
      prepared: boolean;
      saved_occurrence: boolean;
    };
    let selection: Selection | undefined;
    if (action === "save") {
      const result = await client.query<Selection>(
        `INSERT INTO vokai_reading_selection(owner_id,reading_id,sense_key,lookup_id,meaning,prep_after)
      VALUES($1,$2,$3,$4,coalesce($5,$6),now()+interval '12 seconds')
      ON CONFLICT(owner_id,reading_id,sense_key) DO UPDATE SET
        meaning=coalesce($5,vokai_reading_selection.meaning)
      RETURNING meaning, prepared_entry IS NOT NULL AS prepared, lookup_id=$4 AS saved_occurrence`,
        [owner, reading, key, id, meaning ?? null, resolution.meaning],
      );
      selection = result.rows[0];
      await client.query(
        `UPDATE vokai_reader_lookup
         SET audio_voice=CASE WHEN audio_requested_at IS NULL THEN coalesce($3,audio_voice) ELSE audio_voice END,audio_requested_at=coalesce(audio_requested_at,now()),audio_failed=false
         WHERE owner_id=$1 AND id=$2 AND audio_key IS NULL`,
        [owner, id, voice ?? null],
      );
    } else if (action === "remove")
      await client.query(
        "DELETE FROM vokai_reading_selection WHERE owner_id=$1 AND reading_id=$2 AND sense_key=$3",
        [owner, reading, key],
      );
    if (action !== "remove")
      await client.query(
        `INSERT INTO vokai_personal_vocabulary(owner_id,sense_key,lemma,status) VALUES($1,$2,$3,$4)
      ON CONFLICT(owner_id,sense_key) DO UPDATE SET status=excluded.status,updated_at=now()`,
        [
          owner,
          key,
          lemmaKey(resolution.lemma),
          action === "save" ? "saved" : "known",
        ],
      );
    else
      await client.query(
        `DELETE FROM vokai_personal_vocabulary v WHERE owner_id=$1 AND sense_key=$2 AND status='saved'
      AND NOT EXISTS(SELECT 1 FROM vokai_reading_selection s WHERE s.owner_id=v.owner_id AND s.sense_key=v.sense_key)`,
        [owner, key],
      );
    await client.query("COMMIT");
    return {
      ...termRow(row),
      status:
        action === "remove"
          ? "consulted"
          : action === "save"
            ? "saved"
            : "known",
      meaning: selection?.meaning,
      prepared: selection?.prepared,
      savedOccurrence: selection?.saved_occurrence,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function setLookupSentenceTranslation(
  owner: string,
  reading: string,
  id: string,
  translation: string,
) {
  await database().query(
    `UPDATE vokai_reader_lookup
     SET resolution=jsonb_set(resolution,'{translation}',to_jsonb($4::text))
     WHERE owner_id=$1 AND reading_id=$2 AND id=$3
       AND resolution->>'translation' LIKE 'Sentido en contexto:%'`,
    [owner, reading, id, translation.slice(0, 520)],
  );
  await database().query(
    `UPDATE vokai_reading_selection
     SET prepared_entry=NULL
     WHERE owner_id=$1 AND reading_id=$2 AND lookup_id=$3`,
    [owner, reading, id],
  );
}
