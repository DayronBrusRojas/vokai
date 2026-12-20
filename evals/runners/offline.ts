import { execSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  assembleAuthoritativePrompt,
  resolvePromptSpec,
} from "../../prompts/registry.mjs";
import { loadPilotDataset, loadRecordedResponses } from "../datasets/load.ts";
import { aggregateEvaluations } from "../metrics/aggregate.ts";
import { scoreCase } from "../metrics/scoring.ts";
import type { EvalCase } from "../schemas/dataset.ts";
import {
  candidateBatchResponseSchema,
  evalRunSchema,
  type EvalRun,
  type RecordedCaseResponse,
} from "../schemas/run.ts";

export class OfflineNetworkError extends Error {
  constructor() {
    super(
      "External network requests are forbidden in Vokai Evals offline mode.",
    );
    this.name = "OfflineNetworkError";
  }
}

function readGitState() {
  try {
    const gitCommit = execSync("git rev-parse HEAD", {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const status = execSync("git status --short", {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return { gitCommit, gitDirty: status.length > 0 };
  } catch {
    return { gitCommit: "unknown", gitDirty: true };
  }
}

/**
 * Executes a deterministic offline evaluation with `globalThis.fetch` blocked
 * so no external HTTP calls or AI provider requests can occur.
 */
export async function withOfflineNetworkGuard<T>(
  fn: () => Promise<T>,
): Promise<T> {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new OfflineNetworkError();
  };
  try {
    return await fn();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

export interface OfflineEvalOptions {
  experimentId: string;
  sourceKind: EvalRun["trace"]["sourceKind"];
  cases?: readonly EvalCase[];
  datasetVersion?: string;
  datasetHash?: string;
  responses: readonly RecordedCaseResponse[];
  rubricPath?: string;
  provider?: string;
  effectiveModel?: string | null;
  promptTaskId?: string | null;
  config?: Record<string, unknown>;
  timestamp?: string;
}

export async function runOfflineEvaluation(
  options: OfflineEvalOptions,
): Promise<EvalRun> {
  return withOfflineNetworkGuard(async () => {
    const dataset = options.cases
      ? undefined
      : await loadPilotDataset({ checkPilotQuotas: true });
    if (dataset && !dataset.valid) {
      throw new Error(`Invalid pilot dataset: ${dataset.errors.join("; ")}`);
    }
    const cases = options.cases ?? dataset!.cases;
    const datasetVersion = options.datasetVersion ?? dataset!.version;
    const datasetHash = options.datasetHash ?? dataset!.hash;

    const rubricRaw = await readFile(
      options.rubricPath ?? resolve("evals/rubrics/v1.json"),
      "utf8",
    );
    const rubric = JSON.parse(rubricRaw) as { version: string };

    let promptId: string | null = null;
    let promptVersion: string | null = null;
    let templateHash: string | null = null;
    let assembledHash: string | null = null;

    if (options.promptTaskId) {
      const spec = resolvePromptSpec(options.promptTaskId);
      const assembled = assembleAuthoritativePrompt({
        taskId: spec.taskId,
        requestedVersion: spec.version,
        requestedTemplateHash: spec.templateHash,
        outputSchema: {
          type: "object",
          properties: { entries: { type: "array" } },
        } as { properties?: Record<string, unknown> },
        serializedInput: "",
      });
      promptId = spec.taskId;
      promptVersion = spec.version;
      templateHash = spec.templateHash;
      assembledHash = assembled.ok ? assembled.trace.assembledHash : null;
    }

    const byCaseId = new Map<string, RecordedCaseResponse>();
    for (const response of options.responses) {
      const validated = candidateBatchResponseSchema.parse(response);
      if (byCaseId.has(validated.caseId)) {
        throw new Error(
          `Duplicate recorded response for caseId: ${validated.caseId}`,
        );
      }
      byCaseId.set(validated.caseId, validated);
    }

    const evaluatedCases = cases.map((evalCase) =>
      scoreCase(evalCase, byCaseId.get(evalCase.id)),
    );
    const summary = aggregateEvaluations(evaluatedCases);
    const { gitCommit, gitDirty } = readGitState();

    const disclaimer =
      options.sourceKind === "synthetic_offline_fixture"
        ? "SYNTHETIC OFFLINE FIXTURE: validates evaluator metrics and rejection logic only; does NOT measure real Antigravity or model accuracy."
        : `RECORDED PROVIDER OUTPUT: ${evaluatedCases.length} cases (${evaluatedCases.filter((c) => c.split === "dev").length} dev / ${evaluatedCases.filter((c) => c.split === "holdout").length} holdout) are exploratory and NOT sufficient to claim statistical superiority.`;

    return evalRunSchema.parse({
      trace: {
        experimentId: options.experimentId,
        sourceKind: options.sourceKind,
        datasetVersion,
        datasetHash,
        rubricVersion: rubric.version,
        gitCommit,
        gitDirty,
        provider: options.provider ?? "offline-fixture",
        effectiveModel: options.effectiveModel ?? null,
        promptId,
        promptVersion,
        templateHash,
        assembledHash,
        config: options.config ?? {},
        timestamp: options.timestamp ?? new Date().toISOString(),
        caseCount: evaluatedCases.length,
      },
      disclaimer,
      summary,
      cases: evaluatedCases,
    });
  });
}

export async function loadValidatedResponsesFile(filePath: string) {
  const { rows, errors } = await loadRecordedResponses(filePath);
  if (errors.length > 0) {
    throw new Error(`Invalid JSONL responses: ${errors.join("; ")}`);
  }
  return rows.map((row, index) => {
    const parsed = candidateBatchResponseSchema.safeParse(row);
    if (!parsed.success) {
      throw new Error(
        `response[${index}]: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`,
      );
    }
    return parsed.data;
  });
}
