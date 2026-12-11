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
}

export async function queueAnalysis(
  owner: string,
  url: string,
  level: DeckInput["level"],
) {
  const id = randomUUID();
  const pool = database();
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
): Promise<
  (AnalysisView & { url: string; level: DeckInput["level"] }) | undefined
> {
  const {
    rows: [row],
  } = await database().query<AnalysisRow>(
    "SELECT id,url,level,stage,result FROM vokai_document_analysis WHERE owner_id=$1 AND id=$2",
    [owner, id],
  );
  return (
    row && {
      id,
      url: row.url,
      level: row.level,
      stage: row.stage,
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
     UPDATE vokai_document_analysis a SET stage='extracting', lease_token=$1, lease_until=now()+interval '6 minutes'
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
