import { randomUUID } from "node:crypto";
import type { DeckInput } from "../domain/decks.ts";
import type {
  AnalyzedDocument,
  AnalysisStage,
  AnalysisView,
} from "../domain/document.ts";
import { database } from "./decks.ts";

interface AnalysisRow {
  owner_id: string;
  id: string;
  url: string;
  level: DeckInput["level"];
  stage: AnalysisStage;
  result: AnalyzedDocument | null;
  created_at: Date;
}

export async function queueAnalysis(
  owner: string,
  url: string,
  level: DeckInput["level"],
  refresh = false,
) {
  const id = randomUUID();
  const pool = database();
  if (!refresh) {
    const {
      rows: [saved],
    } = await pool.query<{ id: string }>(
      `SELECT id FROM vokai_document_analysis
       WHERE owner_id=$1 AND url=$2 AND level=$3 AND stage='done'
         AND result->>'state' IN ('SUCCESS', 'PARTIAL_CONTENT')
         AND result ? 'reviewedParagraphs' AND created_at >= now()-interval '24 hours'
       ORDER BY created_at DESC LIMIT 1`,
      [owner, url, level],
    );
    if (saved) return saved.id;
  }
  const inserted = await pool.query(
    `INSERT INTO vokai_document_analysis(owner_id,id,url,level)
     VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id`,
    [owner, id, url, level],
  );
  if (inserted.rowCount) return id;
  const {
    rows: [active],
  } = await pool.query<AnalysisRow>(
    "SELECT id,url,level FROM vokai_document_analysis WHERE owner_id=$1 AND stage<>'done'",
    [owner],
  );
  return active?.url === url && active.level === level ? active.id : undefined;
}

export async function getAnalysis(
  owner: string,
  id: string,
  includeLibrary = false,
): Promise<
  (AnalysisView & { url: string; level: DeckInput["level"] }) | undefined
> {
  const {
    rows: [row],
  } = await database().query<AnalysisRow>(
    "SELECT id,url,level,stage,result,created_at FROM vokai_document_analysis WHERE owner_id=$1 AND id=$2",
    [owner, id],
  );
  let knownLemmas: string[] | undefined;
  if (includeLibrary && row?.result?.candidates.length) {
    const { rows } = await database().query<{ lemma: string }>(
      `SELECT DISTINCT lower(card->>'lemma') AS lemma
       FROM vokai_deck d CROSS JOIN LATERAL jsonb_array_elements(d.cards) AS card
       WHERE d.owner_id=$1 AND d.target_deck_id IS NULL AND lower(card->>'lemma')=ANY($2::text[])`,
      [owner, row.result.candidates.map(({ lemma }) => lemma)],
    );
    knownLemmas = rows.map(({ lemma }) => lemma);
  }
  return (
    row && {
      id,
      url: row.url,
      level: row.level,
      stage: row.stage,
      startedAt: row.created_at.toISOString(),
      knownLemmas,
      result: row.result ?? undefined,
    }
  );
}

export async function claimAnalysis() {
  const token = randomUUID();
  const {
    rows: [row],
  } = await database().query<AnalysisRow>(
    `WITH picked AS (
       SELECT owner_id,id FROM vokai_document_analysis
       WHERE stage='queued' OR (stage<>'done' AND lease_until < now())
       ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1
     )
     UPDATE vokai_document_analysis a SET stage='connecting', lease_token=$1, lease_until=now()+interval '11 minutes'
     FROM picked WHERE a.owner_id=picked.owner_id AND a.id=picked.id RETURNING a.*`,
    [token],
  );
  return row && { ...row, token };
}

export async function writeAnalysis(
  job: Pick<AnalysisRow, "owner_id" | "id"> & { token: string },
  stage: AnalysisStage,
  result?: AnalyzedDocument,
) {
  const update = await database().query(
    `UPDATE vokai_document_analysis SET stage=$4,result=$5,
     lease_token=CASE WHEN $4='done' THEN NULL ELSE lease_token END,
     lease_until=CASE WHEN $4='done' THEN NULL ELSE lease_until END
     WHERE owner_id=$1 AND id=$2 AND lease_token=$3`,
    [
      job.owner_id,
      job.id,
      job.token,
      stage,
      result ? JSON.stringify(result) : null,
    ],
  );
  if (!update.rowCount) throw new Error("Analysis lease expired");
}

export async function requeueAnalysis(
  job: Pick<AnalysisRow, "owner_id" | "id"> & { token: string },
) {
  await database().query(
    `UPDATE vokai_document_analysis SET stage='queued', lease_token=NULL, lease_until=NULL
     WHERE owner_id=$1 AND id=$2 AND lease_token=$3`,
    [job.owner_id, job.id, job.token],
  );
}
