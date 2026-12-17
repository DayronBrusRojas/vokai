import { randomUUID } from "node:crypto";
import {
  accessStates,
  analysisStages,
  isUsable,
  type AnalysisStage,
  type AnalyzedDocument,
} from "../../domain/document.ts";
import {
  readingMetadata,
  readingWords,
  type ReadingChapter,
  type ReadingChapterOutline,
  type ReadingMetadata,
  type ReadingSummary,
} from "../../domain/reading.ts";
import { database } from "../decks.ts";
import { getAnalysis } from "../analysis.ts";
export type ReadingRow = {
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

export const readingColumns = `r.*, a.stage,
  CASE WHEN a.result->>'state' NOT IN ('SUCCESS','PARTIAL_CONTENT') THEN a.result END AS result,
  (SELECT count(*)::int FROM vokai_reader_lookup l WHERE l.owner_id=r.owner_id AND l.reading_id=r.id AND l.resolution IS NOT NULL) AS consulted,
  (SELECT count(DISTINCT v.sense_key)::int FROM vokai_reader_lookup l JOIN vokai_personal_vocabulary v ON v.owner_id=l.owner_id AND v.sense_key=l.resolution->>'senseKey'
    WHERE l.owner_id=r.owner_id AND l.reading_id=r.id AND v.status='known') AS known,
  (SELECT count(*)::int FROM vokai_reading_selection s WHERE s.owner_id=r.owner_id AND s.reading_id=r.id) AS saved,
  (SELECT count(*)::int FROM vokai_deck d CROSS JOIN LATERAL jsonb_array_elements(d.cards) c
    WHERE d.owner_id=r.owner_id AND d.id=r.deck_id AND c->'readingReference'->>'id'=r.id::text) AS generated`;

export function chapterOutline(c: ReadingChapter): ReadingChapterOutline {
  return {
    title: c.title,
    ...(c.subtitle ? { subtitle: c.subtitle } : {}),
    count: c.paragraphs.length,
    ...(c.url ? { url: c.url } : {}),
    loaded: c.loaded !== false,
  };
}

export function summarize(r: ReadingRow): ReadingSummary {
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

export async function materialize(owner: string, row: ReadingRow) {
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

export async function getChapter(owner: string, id: string, index: number) {
  const {
    rows: [row],
  } = await database().query<{ chapter: ReadingChapter | null }>(
    "SELECT chapters->$3::int AS chapter FROM vokai_reading WHERE owner_id=$1 AND id=$2",
    [owner, id, index],
  );
  return row?.chapter;
}

export function readerStage(stage: AnalysisStage) {
  return analysisStages[stage];
}
