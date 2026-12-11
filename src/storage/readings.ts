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
  lemmaKey,
  readingCitation,
  readerSense,
  readingMetadata,
  readingWords,
  type ReaderResolution,
  type ReadingChapter,
  type ReadingLocation,
  type ReadingMetadata,
  type ReadingPosition,
  type ReadingSummary,
  type ReadingTerm,
  type ReadingView,
} from "../domain/reading.ts";
import {
  createDeckSchema,
  type DeckInput,
  type GenerationPlan,
} from "../domain/decks.ts";
import { normalizePassage } from "../domain/stages.ts";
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

export async function createReading(
  owner: string,
  input: {
    title: string;
    author?: string;
    format: string;
    sourceUrl?: string;
    analysisId?: string;
    chapters?: ReadingChapter[];
    metadata?: ReadingMetadata;
    importStartedAt?: Date;
  },
) {
  const id = input.analysisId ?? randomUUID();
  await database().query(
    `INSERT INTO vokai_reading(owner_id,id,title,author,source_format,source_url,analysis_id,chapters,metadata,import_started_at,import_ready_at)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,CASE WHEN $10::timestamptz IS NOT NULL AND $7::uuid IS NULL THEN clock_timestamp() END)
    ON CONFLICT (owner_id,id) DO NOTHING`,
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
      input.importStartedAt ?? null,
    ],
  );
  return id;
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
    `SELECT l.*,s.meaning,s.prepared_entry IS NOT NULL AS prepared, CASE
       WHEN v.status='known' THEN 'known' WHEN d.card_id IS NOT NULL THEN 'learning'
       WHEN s.lookup_id IS NOT NULL THEN 'saved' ELSE 'consulted' END AS status
    FROM vokai_reader_lookup l
    LEFT JOIN vokai_reading_selection s ON s.owner_id=l.owner_id AND s.reading_id=l.reading_id AND s.lookup_id=l.id
    LEFT JOIN vokai_personal_vocabulary v ON v.owner_id=l.owner_id AND v.sense_key=l.resolution->>'senseKey'
    LEFT JOIN LATERAL (SELECT c->>'id' AS card_id FROM vokai_deck deck CROSS JOIN LATERAL jsonb_array_elements(deck.cards) c
      WHERE deck.owner_id=l.owner_id AND deck.id=$4 AND c->'readingReference'->>'id'=l.reading_id::text
        AND EXISTS (SELECT 1 FROM vokai_review_state review WHERE review.owner_id=deck.owner_id AND review.deck_id=deck.id AND review.card_id::text=c->>'id')
        AND (c->'readingReference'->>'chapter')::int=l.chapter AND (c->'readingReference'->>'paragraph')::int=l.paragraph
        AND (c->'readingReference'->>'offset')::int=l.start_offset LIMIT 1) d ON true
    WHERE l.owner_id=$1 AND l.reading_id=$2 AND (l.chapter=$3 OR s.lookup_id IS NOT NULL) AND l.resolution IS NOT NULL
    ORDER BY l.chapter,l.paragraph,l.start_offset`,
    [owner, id, number, row.deck_id],
  );
  return {
    ...summarize(row),
    chapters: row.chapters.map((c) => ({
      title: c.title,
      count: c.paragraphs.length,
    })),
    chapter: row.chapters[number],
    terms: terms.map(termRow),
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
    WHERE vokai_reader_lookup.resolution IS NULL AND coalesce(vokai_reader_lookup.lease_until,'-infinity')<now()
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
    ],
  );
  if (claimed) return { term: termRow(claimed), token };
  const {
    rows: [cached],
  } = await database().query<LookupRow>(
    `SELECT l.*,s.meaning,s.prepared_entry IS NOT NULL AS prepared,CASE WHEN s.lookup_id IS NOT NULL THEN 'saved' WHEN v.status='known' THEN 'known' ELSE 'consulted' END AS status
    FROM vokai_reader_lookup l LEFT JOIN vokai_reading_selection s ON s.owner_id=l.owner_id AND s.reading_id=l.reading_id AND s.lookup_id=l.id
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
            senseKey: readerSense(resolution),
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
    let savedMeaning: string | undefined;
    if (action === "save") {
      const {
        rows: [selection],
      } = await client.query<{ meaning: string }>(
        `INSERT INTO vokai_reading_selection(owner_id,reading_id,sense_key,lookup_id,meaning,prep_after)
      VALUES($1,$2,$3,$4,coalesce($5,$6),now()+interval '12 seconds')
      ON CONFLICT(owner_id,reading_id,sense_key) DO UPDATE SET
        lookup_id=excluded.lookup_id,meaning=coalesce($5,vokai_reading_selection.meaning),
        prep_after=CASE WHEN vokai_reading_selection.lookup_id=excluded.lookup_id
          AND ($5 IS NULL OR $5=vokai_reading_selection.meaning) AND vokai_reading_selection.prepared_entry IS NOT NULL
          THEN NULL ELSE excluded.prep_after END,
        prep_token=NULL,
        prepared_entry=CASE WHEN vokai_reading_selection.lookup_id=excluded.lookup_id
          AND ($5 IS NULL OR $5=vokai_reading_selection.meaning) THEN vokai_reading_selection.prepared_entry END
      RETURNING meaning`,
        [owner, reading, key, id, meaning ?? null, resolution.meaning],
      );
      savedMeaning = selection.meaning;
      await client.query(
        `UPDATE vokai_reader_lookup
         SET audio_requested_at=coalesce(audio_requested_at,now()),audio_failed=false
         WHERE owner_id=$1 AND id=$2 AND audio_key IS NULL`,
        [owner, id],
      );
    } else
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
      meaning: savedMeaning,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function prepareReadingDeck(
  owner: string,
  reading: string,
  requestId: string,
  target: string | null,
  voice: DeckInput["voice"],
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
      return requestId;
    }
    if (
      target &&
      !(
        await client.query(
          "SELECT 1 FROM vokai_deck WHERE owner_id=$1 AND id=$2 AND stage='completed' AND target_deck_id IS NULL",
          [owner, target],
        )
      ).rowCount
    ) {
      await client.query("ROLLBACK");
      return;
    }
    const { rows: entries } = await client.query<LookupRow>(
      `SELECT l.*,s.meaning,s.prepared_entry FROM vokai_reading_selection s JOIN vokai_reader_lookup l ON l.owner_id=s.owner_id AND l.id=s.lookup_id
      WHERE s.owner_id=$1 AND s.reading_id=$2 ORDER BY s.created_at,s.sense_key LIMIT 101`,
      [owner, reading],
    );
    if (!entries.length || entries.length > 100) {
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
          voice === "af_heart" && entry.audio_requested_at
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
      title: r.title.slice(0, 100),
      level: "B2",
      maxCards: entries.length,
      source: { kind: "text", text: sourceText },
      voice,
      speed: 1,
    });
    if (!parsed.success) {
      await client.query("ROLLBACK");
      return;
    }
    const input = parsed.data;
    await client.query(
      "INSERT INTO vokai_deck(owner_id,id,input,target_deck_id,generation_plan) VALUES($1,$2,$3,$4,$5)",
      [owner, requestId, JSON.stringify(input), target, JSON.stringify(plan)],
    );
    await client.query(
      "INSERT INTO vokai_reader_deck_measurement(owner_id,deck_id,reading_id) VALUES($1,$2,$3)",
      [owner, requestId, reading],
    );
    await client.query(
      "UPDATE vokai_reading SET deck_id=$3 WHERE owner_id=$1 AND id=$2",
      [owner, reading, target ?? requestId],
    );
    await client.query("COMMIT");
    return requestId;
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
