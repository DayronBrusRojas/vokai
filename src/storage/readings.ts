import { randomUUID } from "node:crypto";
import {
  analysisStages,
  accessStates,
  isUsable,
  candidateKey,
  type AnalyzedDocument,
  type AnalysisStage,
} from "../domain/document.ts";
import {
  cardMatchesReadingSense,
  contextualSenseKey,
  lemmaKey,
  mergeNovel,
  readingCitation,
  readingMetadata,
  readingWords,
  replaceableTitle,
  type ReaderResolution,
  type ReadingChapter,
  type ReadingDeck,
  type ReadingLocation,
  type ReadingMetadata,
  type ReadingNovel,
  type ReadingPosition,
  type ReadingChapterOutline,
  type ReadingSummary,
  type ReadingTerm,
  type ReadingView,
} from "../domain/reading.ts";
import {
  createDeckSchema,
  hasPreparedReadingPlan,
  type DeckInput,
  type GenerationPlan,
  type StudyCard,
} from "../domain/decks.ts";
import { normalizePassage } from "../domain/stages.ts";
import { buildDictionaryPreparedEntry } from "../domain/english-dictionary.ts";
import { database } from "./decks.ts";
import { getAnalysis } from "./analysis.ts";

type ReadingRow = {
  id: string;
  title: string;
  author: string | null;
  source_url: string | null;
  source_format: string;
  analysis_id: string | null;
  chapters: ReadingChapter[];
  metadata: ReadingMetadata | Record<string, never>;
  position_chapter: number;
  position_paragraph: number;
  position_offset: number;
  position_percent: number;
  position_version: string;
  active_ms: string;
  deck_id: string | null;
  created_at: Date;
  last_read_at: Date | null;
  stage?: AnalysisStage;
  result?: AnalyzedDocument;
  consulted: number;
  known: number;
  saved: number;
  generated: number;
  locations?: [
    chapter: number,
    paragraph: number,
    start: number,
    form: string,
  ][];
};

const readingColumns = `r.*, a.stage,
  CASE WHEN a.result->>'state' NOT IN ('SUCCESS','PARTIAL_CONTENT') THEN a.result END AS result,
  (SELECT count(*)::int FROM vokai_reader_lookup l WHERE l.owner_id=r.owner_id AND l.reading_id=r.id AND l.resolution IS NOT NULL) AS consulted,
  (SELECT count(DISTINCT v.sense_key)::int FROM vokai_reader_lookup l JOIN vokai_personal_vocabulary v ON v.owner_id=l.owner_id AND v.sense_key=l.resolution->>'senseKey'
    WHERE l.owner_id=r.owner_id AND l.reading_id=r.id AND v.status='known') AS known,
  (SELECT count(*)::int FROM vokai_reading_selection s WHERE s.owner_id=r.owner_id AND s.reading_id=r.id) AS saved,
  (SELECT count(*)::int FROM vokai_deck d CROSS JOIN LATERAL jsonb_array_elements(d.cards) c
    WHERE d.owner_id=r.owner_id AND d.id=r.deck_id AND c->'readingReference'->>'id'=r.id::text) AS generated`;

function chapterOutline(c: ReadingChapter): ReadingChapterOutline {
  return {
    title: c.title,
    ...(c.subtitle ? { subtitle: c.subtitle } : {}),
    count: c.paragraphs.length,
    ...(c.url ? { url: c.url } : {}),
    loaded: c.loaded !== false,
  };
}

function summarize(r: ReadingRow): ReadingSummary {
  return {
    id: r.id,
    title: r.title,
    author: r.author,
    sourceUrl: r.source_url,
    format: r.source_format,
    stage: r.stage,
    error: r.result ? accessStates[r.result.state] : undefined,
    createdAt: r.created_at.toISOString(),
    lastReadAt: r.last_read_at?.toISOString() ?? null,
    chapterTitle: r.chapters?.[r.position_chapter]?.title,
    metadata: r.metadata.coverage ? (r.metadata as ReadingMetadata) : undefined,
    deckId: r.deck_id,
    position: {
      chapter: r.position_chapter,
      paragraph: r.position_paragraph,
      offset: r.position_offset,
      fraction: r.position_percent,
      version: Number(r.position_version),
    },
    consulted: r.consulted,
    known: r.known,
    saved: r.saved,
    generated: r.generated,
    activeMs: Number(r.active_ms),
    unclassified:
      r.metadata.coverage && r.locations
        ? Math.max(
            0,
            r.metadata.words -
              new Set(
                r.locations.flatMap(([chapter, paragraph, start, form]) =>
                  readingWords(form).map(
                    (word) => `${chapter}/${paragraph}/${start + word.start}`,
                  ),
                ),
              ).size,
          )
        : undefined,
  };
}

export async function readingExists(owner: string, id: string) {
  const result = await database().query(
    "SELECT 1 FROM vokai_reading WHERE owner_id=$1 AND id=$2",
    [owner, id],
  );
  return result.rowCount === 1;
}

export async function createReading(
  owner: string,
  input: {
    id?: string;
    title: string;
    author?: string;
    format: string;
    sourceUrl?: string;
    analysisId?: string;
    chapters?: ReadingChapter[];
    metadata?: ReadingMetadata;
    importStartedAt?: Date;
    initialChapter?: number;
  },
) {
  const id = input.analysisId ?? input.id ?? randomUUID();
  const initialChapter = Math.max(
    0,
    Math.min(
      input.initialChapter ?? 0,
      Math.max(0, (input.chapters?.length ?? 1) - 1),
    ),
  );
  const result = await database().query(
    `INSERT INTO vokai_reading(owner_id,id,title,author,source_format,source_url,analysis_id,chapters,metadata,position_chapter,import_started_at,import_ready_at)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,CASE WHEN $11::timestamptz IS NOT NULL AND $7::uuid IS NULL THEN clock_timestamp() END)
    ON CONFLICT (owner_id,id) DO NOTHING RETURNING id`,
    [
      owner,
      id,
      input.title,
      input.author ?? null,
      input.format,
      input.sourceUrl ?? null,
      input.analysisId ?? null,
      JSON.stringify(input.chapters ?? []),
      JSON.stringify(input.metadata ?? {}),
      initialChapter,
      input.importStartedAt ?? null,
    ],
  );
  return { id, created: result.rowCount === 1 };
}

async function materialize(owner: string, row: ReadingRow) {
  if (
    !row.analysis_id ||
    row.stage !== "done" ||
    row.chapters.length ||
    row.result
  )
    return;
  const analysis = await getAnalysis(owner, row.analysis_id, false, "reader");
  const result = analysis?.result;
  if (!result || !isUsable(result.state)) return;
  const title = result.title || row.title;
  const chapters = [
    {
      title,
      paragraphs:
        result.paragraphEvidence?.map(({ start, end }) =>
          result.text.slice(start, end),
        ) ?? result.text.split(/\n\n/u),
    },
  ];
  const metadata = readingMetadata(chapters, {
    coverage: result.state,
    ...(result.recoveredWords === undefined
      ? {}
      : { recoveredWords: result.recoveredWords }),
    excludedBlocks: result.excludedBlocks ?? 0,
    credits: result.attributions ?? [],
    notes: result.notes,
    warnings: result.warnings,
  });
  await database().query(
    `UPDATE vokai_reading SET chapters=$3,metadata=$4,title=$5,author=$6,source_url=$7,
     import_ready_at=CASE WHEN import_started_at IS NOT NULL THEN clock_timestamp() END
     WHERE owner_id=$1 AND id=$2 AND chapters='[]'`,
    [
      owner,
      row.id,
      JSON.stringify(chapters),
      JSON.stringify(metadata),
      title,
      result.author ?? null,
      result.sourceUrl ?? row.source_url,
    ],
  );
  Object.assign(row, {
    chapters,
    metadata,
    title,
    author: result.author ?? null,
    source_url: result.sourceUrl ?? row.source_url,
  });
}

export async function listReadings(owner: string) {
  const { rows } = await database().query<ReadingRow>(
    `SELECT ${readingColumns},
    coalesce((SELECT jsonb_agg(jsonb_build_array(l.chapter,l.paragraph,l.start_offset,l.form)) FROM vokai_reader_lookup l
      WHERE l.owner_id=r.owner_id AND l.reading_id=r.id AND l.resolution IS NOT NULL),'[]'::jsonb) AS locations
    FROM vokai_reading r LEFT JOIN vokai_document_analysis a ON a.owner_id=r.owner_id AND a.id=r.analysis_id
    WHERE r.owner_id=$1 ORDER BY coalesce(r.last_read_at,r.created_at) DESC LIMIT 100`,
    [owner],
  );
  return rows.map(summarize);
}

export async function getKnownReadingSenses(owner: string) {
  const { rows } = await database().query<{ sense_key: string }>(
    "SELECT sense_key FROM vokai_personal_vocabulary WHERE owner_id=$1 AND status='known'",
    [owner],
  );
  return new Set(rows.map((row) => row.sense_key));
}

type LookupRow = {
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

function termRow(row: LookupRow): ReadingTerm {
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
    status: row.status ?? "consulted",
    meaning: row.meaning,
    audio: Boolean(row.audio_key),
    prepared: row.prepared,
    senseKey: row.resolution?.senseKey,
    savedOccurrence: row.saved_occurrence,
  };
}

export async function getReading(
  owner: string,
  id: string,
  chapter?: number,
): Promise<ReadingView | undefined> {
  const {
    rows: [row],
  } = await database().query<ReadingRow>(
    `SELECT ${readingColumns} FROM vokai_reading r LEFT JOIN vokai_document_analysis a ON a.owner_id=r.owner_id AND a.id=r.analysis_id WHERE r.owner_id=$1 AND r.id=$2`,
    [owner, id],
  );
  if (!row) return;
  await materialize(owner, row);
  const number = chapter ?? row.position_chapter;
  const { rows: terms } = await database().query<LookupRow>(
    `SELECT l.*,s.meaning,s.lookup_id=l.id AS saved_occurrence,s.prepared_entry IS NOT NULL AS prepared, CASE
       WHEN v.status='known' THEN 'known' WHEN d.card_id IS NOT NULL THEN 'learning'
       WHEN s.lookup_id IS NOT NULL THEN 'saved' ELSE 'consulted' END AS status
    FROM vokai_reader_lookup l
    LEFT JOIN vokai_reading_selection s ON s.owner_id=l.owner_id AND s.reading_id=l.reading_id AND s.sense_key=l.resolution->>'senseKey'
    LEFT JOIN vokai_personal_vocabulary v ON v.owner_id=l.owner_id AND v.sense_key=l.resolution->>'senseKey'
    LEFT JOIN LATERAL (SELECT c->>'id' AS card_id FROM vokai_deck deck CROSS JOIN LATERAL jsonb_array_elements(deck.cards) c
      WHERE deck.owner_id=l.owner_id AND deck.id=$4 AND c->'readingReference'->>'id'=l.reading_id::text
        AND EXISTS (SELECT 1 FROM vokai_review_state review WHERE review.owner_id=deck.owner_id AND review.deck_id=deck.id AND review.card_id::text=c->>'id')
        AND (c->'readingReference'->>'chapter')::int=l.chapter AND (c->'readingReference'->>'paragraph')::int=l.paragraph
        AND (c->'readingReference'->>'offset')::int=l.start_offset LIMIT 1) d ON true
    WHERE l.owner_id=$1 AND l.reading_id=$2 AND (l.chapter=$3 OR s.lookup_id=l.id OR v.status='known') AND l.resolution IS NOT NULL
    ORDER BY l.chapter,l.paragraph,l.start_offset`,
    [owner, id, number, row.deck_id],
  );
  const { rows: linked } = await database().query<
    ReadingDeck & { cards: StudyCard[] }
  >(
    `SELECT d.id,d.input->>'title' AS title,d.stage,jsonb_array_length(d.cards) AS total,d.cards
       FROM vokai_reading_deck_link link
       JOIN vokai_deck d ON d.owner_id=link.owner_id AND d.id=link.deck_id
       WHERE link.owner_id=$1 AND link.reading_id=$2 ORDER BY (d.id=$3) DESC, link.created_at`,
    [owner, id, row.deck_id],
  );
  return {
    ...summarize(row),
    chapters: row.chapters.map(chapterOutline),
    chapter: row.chapters[number],
    terms: terms.map((row) => ({
      ...termRow(row),
      deckIds: linked
        .filter((deck) =>
          deck.cards.some((card) => matchesLookup(card, row, id)),
        )
        .map((deck) => deck.id),
    })),
    linkedDecks: linked.map(({ id, title, total, stage }) => ({
      id,
      title,
      total,
      stage,
    })),
  };
}

async function getChapter(owner: string, id: string, index: number) {
  const {
    rows: [row],
  } = await database().query<{ chapter: ReadingChapter | null }>(
    "SELECT chapters->$3::int AS chapter FROM vokai_reading WHERE owner_id=$1 AND id=$2",
    [owner, id, index],
  );
  return row?.chapter;
}

export async function saveReadingPosition(
  owner: string,
  id: string,
  position: ReadingPosition,
) {
  const chapter = await getChapter(owner, id, position.chapter);
  const p = chapter?.paragraphs[position.paragraph];
  if (!p || p.length < position.offset) return false;
  await database().query(
    `UPDATE vokai_reading SET position_chapter=$3,position_paragraph=$4,position_offset=$5,position_percent=$6,
    position_version=$7,active_ms=active_ms+$8,last_read_at=now() WHERE owner_id=$1 AND id=$2 AND position_version<$7`,
    [
      owner,
      id,
      position.chapter,
      position.paragraph,
      position.offset,
      position.fraction,
      position.version,
      position.activeMs ?? 0,
    ],
  );
  return true;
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
         SET audio_requested_at=coalesce(audio_requested_at,now()),audio_failed=false
         WHERE owner_id=$1 AND id=$2 AND audio_key IS NULL`,
        [owner, id],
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

function matchesLookup(card: StudyCard, lookup: LookupRow, readingId: string) {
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

export async function prepareReadingDeck(
  owner: string,
  reading: string,
  requestId: string,
  target: string | null,
  voice: DeckInput["voice"],
  {
    termId,
    newDeck = false,
    authorize,
  }: {
    termId?: string;
    newDeck?: boolean;
    authorize?: () => Promise<unknown>;
  } = {},
) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const {
      rows: [r],
    } = await client.query<ReadingRow>(
      "SELECT * FROM vokai_reading WHERE owner_id=$1 AND id=$2 FOR UPDATE",
      [owner, reading],
    );
    if (!r) {
      await client.query("ROLLBACK");
      return;
    }
    const {
      rows: [duplicate],
    } = await client.query(
      "SELECT id FROM vokai_deck WHERE owner_id=$1 AND id=$2 AND generation_plan->'reading'->>'id'=$3",
      [owner, requestId, reading],
    );
    if (duplicate) {
      await client.query("COMMIT");
      return { id: requestId };
    }
    const {
      rows: [primary],
    } = await client.query<{ id: string }>(
      "SELECT id FROM vokai_deck WHERE owner_id=$1 AND id=$2 AND target_deck_id IS NULL",
      [owner, r.deck_id],
    );
    target ??= newDeck ? null : (primary?.id ?? null);
    const {
      rows: [existing],
    } = await client.query<{ id: string; includes_term: boolean }>(
      `SELECT job.id, $4::uuid IS NULL OR EXISTS (
        SELECT 1 FROM vokai_reader_lookup lookup,
          jsonb_each(job.generation_plan->'reading'->'entries') entry
        WHERE lookup.owner_id=$1 AND lookup.reading_id=$2 AND lookup.id=$4
          AND entry.value->>'senseKey'=lookup.resolution->>'senseKey'
      ) AS includes_term
      FROM vokai_deck job
      WHERE job.owner_id=$1 AND job.generation_plan->'reading'->>'id'=$2::uuid::text
        AND job.stage NOT IN ('completed','cancelled','error')
        AND (job.target_deck_id IS NOT DISTINCT FROM $3::uuid OR job.id=$3)
      ORDER BY job.created_at LIMIT 1`,
      [owner, reading, target, termId ?? null],
    );
    if (existing) {
      await client.query("COMMIT");
      return { id: existing.id, destinationBusy: !existing.includes_term };
    }
    const {
      rows: [destination],
    } = await client.query<{ cards: StudyCard[]; input: DeckInput }>(
      "SELECT cards,input FROM vokai_deck WHERE owner_id=$1 AND id=$2 AND stage='completed' AND target_deck_id IS NULL",
      [owner, target],
    );
    if (target && !destination) {
      await client.query("ROLLBACK");
      return;
    }
    const { rows: selected } = await client.query<LookupRow>(
      `SELECT l.*,s.meaning,s.prepared_entry FROM vokai_reading_selection s JOIN vokai_reader_lookup l ON l.owner_id=s.owner_id AND l.id=s.lookup_id
      LEFT JOIN vokai_personal_vocabulary v ON v.owner_id=s.owner_id AND v.sense_key=s.sense_key
      WHERE s.owner_id=$1 AND s.reading_id=$2 AND v.status IS DISTINCT FROM 'known'
        AND ($3::uuid IS NULL OR s.sense_key=(SELECT resolution->>'senseKey' FROM vokai_reader_lookup WHERE owner_id=$1 AND reading_id=$2 AND id=$3)) ORDER BY s.created_at,s.sense_key`,
      [owner, reading, termId ?? null],
    );
    const entries = selected
      .filter(
        (entry) =>
          !destination?.cards.some((card) =>
            matchesLookup(card, entry, reading),
          ),
      )
      .slice(0, 100);
    if (!entries.length && selected.length && target) {
      await client.query("COMMIT");
      return { id: target, alreadyIncluded: true };
    }
    if (!entries.length) {
      await client.query("ROLLBACK");
      return;
    }
    const uniqueQuotes = [...new Set(entries.map((e) => e.quote))];
    const text = uniqueQuotes.join("\n\n");
    const sentences = normalizePassage(text).sentences;
    const plan: GenerationPlan = {
      text,
      sourceUrl: r.source_url,
      candidates: [],
      reading: {
        id: reading,
        author: r.author ?? undefined,
        credits: r.metadata.credits ?? [],
        entries: {},
      },
    };
    let quoteOffset = 0;
    const quoteStarts = new Map(
      uniqueQuotes.map((quote) => {
        const start = quoteOffset;
        quoteOffset += quote.length + 2;
        return [quote, start];
      }),
    );
    for (const entry of entries) {
      const start =
        (quoteStarts.get(entry.quote) ?? 0) +
        entry.start_offset -
        entry.quote_offset;
      const s = sentences.find(
        (sentence) =>
          sentence.start <= start &&
          sentence.start + sentence.text.length >= start + entry.form.length,
      );
      if (!s || !entry.resolution) continue;
      const candidate = {
        form: entry.form,
        lemma: entry.resolution.lemma,
        sentenceId: s.id,
        selectionId: entry.id,
      };
      plan.candidates.push(candidate);
      plan.reading!.entries[candidateKey(candidate)] = {
        senseKey: entry.resolution.senseKey,
        resolution: {
          ...entry.resolution,
          meaning: entry.meaning ?? entry.resolution.meaning,
        },
        chapter: entry.chapter,
        paragraph: entry.paragraph,
        offset: entry.start_offset,
        sentenceOffset: start - s.start,
        preparedEntry: entry.prepared_entry ?? undefined,
        preparedWordAudio:
          (destination?.input.voice ?? voice) === "af_heart" &&
          entry.audio_requested_at
            ? (entry.audio_key ?? undefined)
            : undefined,
      };
    }
    if (plan.candidates.length !== entries.length) {
      await client.query("ROLLBACK");
      return;
    }
    const sourceText =
      text.length >= 20
        ? text
        : (r.chapters[entries[0].chapter]?.paragraphs[entries[0].paragraph] ??
          text);
    const parsed = createDeckSchema.safeParse({
      requestId,
      title: destination?.input.title ?? r.title.slice(0, 100),
      level: "B2",
      maxCards: entries.length,
      source: { kind: "text", text: sourceText },
      voice: destination?.input.voice ?? voice,
      speed: 1,
    });
    if (!parsed.success) {
      await client.query("ROLLBACK");
      return;
    }
    const input = parsed.data;
    if (!hasPreparedReadingPlan(plan)) {
      let authorized = false;
      if (authorize) {
        try {
          await authorize();
          authorized = true;
        } catch {
          authorized = false;
        }
      }
      if (!authorized) {
        // Populate deterministic dictionary prepared entries so decks can be
        // compiled locally with Kokoro audio and licensed images without an LLM agent.
        for (const entry of entries) {
          if (!entry.resolution) continue;
          const matchingCandidate = plan.candidates.find(
            (c) => c.selectionId === entry.id,
          );
          if (!matchingCandidate) continue;
          const key = candidateKey(matchingCandidate);
          const planEntry = plan.reading?.entries[key];
          if (planEntry && !planEntry.preparedEntry) {
            planEntry.preparedEntry = buildDictionaryPreparedEntry({
              form: entry.form,
              quote: entry.quote,
              resolution: entry.resolution,
              meaning: entry.meaning,
            });
          }
        }
      }
    }
    if (!hasPreparedReadingPlan(plan)) await authorize?.();
    await client.query(
      "INSERT INTO vokai_deck(owner_id,id,input,target_deck_id,generation_plan) VALUES($1,$2,$3,$4,$5)",
      [owner, requestId, JSON.stringify(input), target, JSON.stringify(plan)],
    );
    await client.query(
      "INSERT INTO vokai_reader_deck_measurement(owner_id,deck_id,reading_id) VALUES($1,$2,$3)",
      [owner, requestId, reading],
    );
    await client.query(
      "INSERT INTO vokai_reading_deck_link(owner_id,reading_id,deck_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
      [owner, reading, target ?? requestId],
    );
    await client.query(
      "UPDATE vokai_reading SET deck_id=$3 WHERE owner_id=$1 AND id=$2 AND NOT EXISTS (SELECT 1 FROM vokai_deck WHERE owner_id=$1 AND id=vokai_reading.deck_id)",
      [owner, reading, target ?? requestId],
    );
    await client.query("COMMIT");
    return { id: requestId };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export function readerStage(stage: AnalysisStage) {
  return analysisStages[stage];
}

function sameChapterUrl(a?: string, b?: string) {
  if (!a || !b) return false;
  return a.replace(/\/+$/, "") === b.replace(/\/+$/, "");
}

function addWarnings(current: string[] | undefined, extra: string[]) {
  return [...new Set([...(current ?? []), ...extra])].slice(-20);
}

export async function getReadingChaptersMeta(owner: string, id: string) {
  const {
    rows: [row],
  } = await database().query<{
    chapters: ReadingChapter[];
    metadata: ReadingMetadata;
    source_url: string | null;
    title: string;
  }>(
    "SELECT chapters, metadata, source_url, title FROM vokai_reading WHERE owner_id=$1 AND id=$2",
    [owner, id],
  );
  return row;
}

export async function saveLoadedReadingChapter(
  owner: string,
  id: string,
  chapterIndex: number,
  loadedChapter: ReadingChapter,
  warnings: string[] = [],
) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const {
      rows: [row],
    } = await client.query<{
      chapters: ReadingChapter[];
      metadata: ReadingMetadata;
    }>(
      "SELECT chapters, metadata FROM vokai_reading WHERE owner_id=$1 AND id=$2 FOR UPDATE",
      [owner, id],
    );
    if (!row || chapterIndex < 0 || chapterIndex >= row.chapters.length) {
      await client.query("ROLLBACK");
      return;
    }
    const existing = row.chapters[chapterIndex];
    const updatedChapter: ReadingChapter = {
      ...existing,
      ...loadedChapter,
      title: existing.title || loadedChapter.title,
      loaded: true,
      tocUrl: existing.tocUrl ?? loadedChapter.tocUrl,
    };
    const chapters = row.chapters.map((item, idx) =>
      idx === chapterIndex ? updatedChapter : item,
    );
    const metadata = readingMetadata(chapters, {
      ...row.metadata,
      warnings: addWarnings(row.metadata.warnings, warnings),
      series: {
        ...row.metadata.series,
        totalDiscovered: chapters.length,
      },
    });
    await client.query(
      "UPDATE vokai_reading SET chapters=$3, metadata=$4 WHERE owner_id=$1 AND id=$2",
      [owner, id, JSON.stringify(chapters), JSON.stringify(metadata)],
    );
    await client.query("COMMIT");
    return {
      chapterIndex,
      chapter: updatedChapter,
      chapters: chapters.map(chapterOutline),
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function appendNextReadingChapter(
  owner: string,
  id: string,
  loadedChapter: ReadingChapter,
  warnings: string[] = [],
) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const {
      rows: [row],
    } = await client.query<{
      chapters: ReadingChapter[];
      metadata: ReadingMetadata;
    }>(
      "SELECT chapters, metadata FROM vokai_reading WHERE owner_id=$1 AND id=$2 FOR UPDATE",
      [owner, id],
    );
    if (!row) {
      await client.query("ROLLBACK");
      return;
    }
    const existingIndex = row.chapters.findIndex((c) =>
      sameChapterUrl(c.url, loadedChapter.url),
    );
    if (existingIndex >= 0) {
      const merged =
        row.chapters[existingIndex].loaded === false
          ? {
              ...row.chapters[existingIndex],
              ...loadedChapter,
              title: row.chapters[existingIndex].title || loadedChapter.title,
              loaded: true,
            }
          : row.chapters[existingIndex];
      const chapters = row.chapters.map((c, i) =>
        i === existingIndex ? merged : c,
      );
      const metadata = readingMetadata(chapters, {
        ...row.metadata,
        warnings: addWarnings(row.metadata.warnings, warnings),
        series: {
          ...row.metadata.series,
          totalDiscovered: chapters.length,
        },
      });
      await client.query(
        "UPDATE vokai_reading SET chapters=$3, metadata=$4 WHERE owner_id=$1 AND id=$2",
        [owner, id, JSON.stringify(chapters), JSON.stringify(metadata)],
      );
      await client.query("COMMIT");
      return {
        chapterIndex: existingIndex,
        chapter: merged,
        chapters: chapters.map(chapterOutline),
      };
    }
    if (row.chapters.length >= 500) {
      await client.query("ROLLBACK");
      return { limitReached: true as const };
    }
    const chapters = [...row.chapters, { ...loadedChapter, loaded: true }];
    const metadata = readingMetadata(chapters, {
      ...row.metadata,
      warnings: addWarnings(row.metadata.warnings, warnings),
      series: {
        ...row.metadata.series,
        totalDiscovered: chapters.length,
      },
    });
    await client.query(
      "UPDATE vokai_reading SET chapters=$3, metadata=$4 WHERE owner_id=$1 AND id=$2",
      [owner, id, JSON.stringify(chapters), JSON.stringify(metadata)],
    );
    await client.query("COMMIT");
    const chapterIndex = chapters.length - 1;
    return {
      chapterIndex,
      chapter: chapters[chapterIndex],
      chapters: chapters.map(chapterOutline),
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function mergeReadingTocChapters(
  owner: string,
  id: string,
  tocLinks: { title: string; url: string }[],
  tocUrl: string,
) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const {
      rows: [row],
    } = await client.query<{
      chapters: ReadingChapter[];
      metadata: ReadingMetadata;
    }>(
      "SELECT chapters, metadata FROM vokai_reading WHERE owner_id=$1 AND id=$2 FOR UPDATE",
      [owner, id],
    );
    if (!row) {
      await client.query("ROLLBACK");
      return;
    }
    // Append only chapters not already present by URL so existing chapter indexes & vocabulary offsets never shift!
    const existingUrls = new Set(
      row.chapters
        .map((c) => c.url?.replace(/\/+$/, ""))
        .filter((u): u is string => Boolean(u)),
    );
    const additions: ReadingChapter[] = [];
    for (const link of tocLinks) {
      const norm = link.url.replace(/\/+$/, "");
      if (existingUrls.has(norm)) continue;
      if (row.chapters.length + additions.length >= 500) break;
      existingUrls.add(norm);
      additions.push({
        title: link.title,
        url: link.url,
        paragraphs: [],
        loaded: false,
        tocUrl,
      });
    }
    const chapters = [...row.chapters, ...additions];
    const metadata = readingMetadata(chapters, {
      ...row.metadata,
      series: {
        tocUrl,
        totalDiscovered: chapters.length,
      },
    });
    await client.query(
      "UPDATE vokai_reading SET chapters=$3, metadata=$4 WHERE owner_id=$1 AND id=$2",
      [owner, id, JSON.stringify(chapters), JSON.stringify(metadata)],
    );
    await client.query("COMMIT");
    return {
      added: additions.length,
      chapters: chapters.map(chapterOutline),
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Stores re-discovered novel data. Idempotent: better evidence is never replaced by
 * weaker evidence, an existing cover survives a failed download, and the reading title
 * is only replaced when it was derived automatically (never a user-chosen title).
 */
export async function applyReadingNovel(
  owner: string,
  id: string,
  detected: ReadingNovel,
) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const {
      rows: [row],
    } = await client.query<{
      title: string;
      chapters: ReadingChapter[];
      metadata: ReadingMetadata;
    }>(
      "SELECT title, chapters, metadata FROM vokai_reading WHERE owner_id=$1 AND id=$2 FOR UPDATE",
      [owner, id],
    );
    if (!row) {
      await client.query("ROLLBACK");
      return;
    }
    const novel = mergeNovel(row.metadata.novel, detected);
    const title =
      novel.titleSource !== "chapter" &&
      replaceableTitle(
        row.title,
        row.metadata.novel?.title,
        row.chapters.map((chapter) => chapter.title),
      )
        ? novel.title
        : row.title;
    const metadata = { ...row.metadata, novel };
    const changed =
      title !== row.title ||
      JSON.stringify(row.metadata.novel) !== JSON.stringify(novel);
    if (changed)
      await client.query(
        "UPDATE vokai_reading SET title=$3, metadata=$4 WHERE owner_id=$1 AND id=$2",
        [owner, id, title, JSON.stringify(metadata)],
      );
    await client.query("COMMIT");
    return { title, novel, changed };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

/** True when the key is the cover or an illustration of this reading owned by this workspace. */
export async function readingHasMedia(owner: string, id: string, key: string) {
  const { rowCount } = await database().query(
    `SELECT 1 FROM vokai_reading r WHERE r.owner_id=$1 AND r.id=$2 AND (
       r.metadata->'novel'->'cover'->>'assetKey'=$3
       OR EXISTS (
         SELECT 1 FROM jsonb_array_elements(r.chapters) c
         CROSS JOIN LATERAL jsonb_array_elements(
           CASE WHEN jsonb_typeof(c->'illustrations')='array' THEN c->'illustrations' ELSE '[]'::jsonb END
         ) i WHERE i->>'assetKey'=$3))`,
    [owner, id, key],
  );
  return Boolean(rowCount);
}

/**
 * Replaces the placeholder sentence translation of a dictionary lookup with a real
 * translation, so cards built from it keep the meaning of the original sentence.
 */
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
