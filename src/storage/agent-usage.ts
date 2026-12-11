import { randomUUID } from "node:crypto";
import type {
  ExecutionOutcome,
  ExecutionReport,
  ExecutionScope,
} from "../domain/agent-usage.ts";
import { database, writeDeckCheckpoint } from "./decks.ts";

export async function trackAgentExecution(
  owner: string,
  provider: string,
  accountId: string,
  scope: ExecutionScope,
  stage: string,
  retry: boolean,
) {
  const id = randomUUID();
  await writeDeckCheckpoint(
    `INSERT INTO vokai_agent_execution(id,owner_id,provider,account_id,analysis_id,job_id,stage,retry,lookup_id,operation,reading_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (id) DO NOTHING`,
    [
      id,
      owner,
      provider,
      accountId,
      "analysisId" in scope ? scope.analysisId : null,
      "jobId" in scope ? scope.jobId : null,
      stage,
      retry,
      "lookupId" in scope ? scope.lookupId : null,
      scope.operation ?? null,
      "readingId" in scope ? scope.readingId : null,
    ],
  );
  const started = performance.now();
  return (outcome: ExecutionOutcome, model?: string) =>
    writeDeckCheckpoint(
      `UPDATE vokai_agent_execution SET finished_at=now(), duration_ms=$3, outcome=$4, model=$5
     WHERE owner_id=$1 AND id=$2 AND finished_at IS NULL`,
      [
        owner,
        id,
        Math.round(performance.now() - started),
        outcome,
        model?.slice(0, 120) ?? null,
      ],
    );
}

const reportFields = `e.provider, e.account_id AS "accountId",
    coalesce(e.operation,'legacy') AS operation,
    count(*)::int AS executions,
    count(*) FILTER (WHERE retry)::int AS retries,
    count(*) FILTER (WHERE outcome NOT IN ('ok','interrupted','running'))::int AS errors,
    count(*) FILTER (WHERE outcome='interrupted' OR (outcome='running' AND started_at<now()-interval '4 minutes'))::int AS interrupted,
    coalesce(sum(duration_ms),0)::float8 AS "durationMs",
    string_agg(DISTINCT model, ', ') AS model,
    sum(input_tokens)::float8 AS "inputTokens", sum(output_tokens)::float8 AS "outputTokens",
    sum(total_tokens)::float8 AS "totalTokens", sum(reasoning_tokens)::float8 AS "reasoningTokens",
    sum(cached_input_tokens)::float8 AS "cachedInputTokens",
    count(*) FILTER (WHERE token_source<>'unavailable')::int AS "tokenRecords",
    CASE WHEN count(DISTINCT token_source) FILTER (WHERE token_source<>'unavailable')>1 THEN 'mixed'
      ELSE coalesce(max(token_source) FILTER (WHERE token_source<>'unavailable'),'unavailable') END AS "tokenSource"`;

export async function getDeckUsage(owner: string, deckId: string) {
  const { rows } = await database().query<ExecutionReport>(
    `WITH jobs AS (
       SELECT id, input->>'analysisId' AS analysis_id FROM vokai_deck
       WHERE owner_id=$1 AND (id=$2 OR target_deck_id=$2)
     ) SELECT ${reportFields} FROM vokai_agent_execution e
     WHERE e.owner_id=$1 AND EXISTS (
       SELECT 1 FROM jobs j WHERE j.id=e.job_id OR j.analysis_id=e.analysis_id::text
     ) GROUP BY e.provider,e.account_id,e.operation ORDER BY e.provider,e.account_id,e.operation`,
    [owner, deckId],
  );
  return rows;
}

export async function getAgentHistory(
  owner: string,
  days: number,
  offsetMinutes: number,
  deckId?: string,
) {
  const { rows } = await database().query<ExecutionReport>(
    `WITH periods AS (
       SELECT (now() AT TIME ZONE 'UTC' - $3::int * interval '1 minute')::date AS today
     ), jobs AS (
       SELECT id, input->>'analysisId' AS analysis_id FROM vokai_deck
       WHERE owner_id=$1 AND (id=$4 OR target_deck_id=$4)
     ) SELECT ${reportFields},
       (e.started_at AT TIME ZONE 'UTC' - $3::int * interval '1 minute')::date::text AS period
     FROM vokai_agent_execution e CROSS JOIN periods
     WHERE e.owner_id=$1 AND (e.started_at AT TIME ZONE 'UTC' - $3::int * interval '1 minute')::date > today - $2::int
       AND ($4::uuid IS NULL OR EXISTS (SELECT 1 FROM jobs j WHERE j.id=e.job_id OR j.analysis_id=e.analysis_id::text))
     GROUP BY e.provider,e.account_id,e.operation,period ORDER BY period DESC,e.provider,e.account_id,e.operation`,
    [owner, days, offsetMinutes, deckId ?? null],
  );
  return rows;
}
