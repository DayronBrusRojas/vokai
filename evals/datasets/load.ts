import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { isSurrogateBoundarySplit } from "../../src/domain/study-evidence.ts";
import {
  evalCaseSchema,
  PILOT_CATEGORY_QUOTAS,
  type EvalCase,
  type EvalCategory,
} from "../schemas/dataset.ts";

export const PILOT_DATASET_VERSION = "pilot-v1";

export interface DatasetValidationResult {
  valid: boolean;
  version: string;
  hash: string;
  cases: EvalCase[];
  errors: string[];
  warnings: string[];
  counts: {
    total: number;
    bySplit: Record<"dev" | "holdout", number>;
    byCategory: Record<string, number>;
    byReviewStatus: Record<string, number>;
  };
}

export function normalizeLemma(text: string) {
  return text.toLowerCase().normalize("NFC").replaceAll("\u2019", "'").trim();
}

export function computeDatasetHash(cases: readonly EvalCase[]) {
  const canonical = [...cases]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((item) => JSON.stringify(item))
    .join("\n");
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

function parseJsonl(raw: string, fileLabel: string) {
  const rows: unknown[] = [];
  const errors: string[] = [];
  const lines = raw.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    try {
      rows.push(JSON.parse(line));
    } catch (error) {
      errors.push(
        `${fileLabel}:${i + 1}: invalid JSON (${error instanceof Error ? error.message : String(error)})`,
      );
    }
  }
  return { rows, errors };
}

/**
 * Validates an array of raw eval cases: schema integrity, duplicate IDs,
 * exact UTF-16 offset slices and surrogate boundaries, optional strict pilot
 * category quotas, and cross-split lemma/text leakage checks.
 */
export function validateCases(
  rawCases: readonly unknown[],
  options: { checkPilotQuotas?: boolean; version?: string } = {},
): DatasetValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const cases: EvalCase[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < rawCases.length; i++) {
    const parsed = evalCaseSchema.safeParse(rawCases[i]);
    if (!parsed.success) {
      errors.push(
        `case[${i}]: ${parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")}`,
      );
      continue;
    }
    const item = parsed.data;
    if (seenIds.has(item.id)) {
      errors.push(`duplicate case id: ${item.id}`);
      continue;
    }
    seenIds.add(item.id);

    if (
      isSurrogateBoundarySplit(item.text, item.startOffset) ||
      isSurrogateBoundarySplit(item.text, item.endOffset)
    ) {
      errors.push(`${item.id}: UTF-16 offset splits a surrogate pair`);
    }
    const slice = item.text.slice(item.startOffset, item.endOffset);
    if (slice !== item.targetForm) {
      errors.push(
        `${item.id}: slice "${slice}" at [${item.startOffset}, ${item.endOffset}) does not equal targetForm "${item.targetForm}"`,
      );
    }
    cases.push(item);
  }

  const bySplit = { dev: 0, holdout: 0 };
  const byCategory: Record<string, number> = {};
  const byReviewStatus: Record<string, number> = {};
  const devLemmas = new Map<string, string>();
  const holdoutLemmas = new Map<string, string>();
  const devTexts = new Map<string, string>();
  const holdoutTexts = new Map<string, string>();

  for (const item of cases) {
    bySplit[item.split]++;
    byCategory[item.category] = (byCategory[item.category] ?? 0) + 1;
    byReviewStatus[item.reviewStatus] =
      (byReviewStatus[item.reviewStatus] ?? 0) + 1;
    const normLemma = normalizeLemma(item.lemma);
    const normText = item.text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();
    if (item.split === "dev") {
      devLemmas.set(normLemma, item.id);
      devTexts.set(normText, item.id);
    } else {
      holdoutLemmas.set(normLemma, item.id);
      holdoutTexts.set(normText, item.id);
    }
  }

  for (const [lemma, devId] of devLemmas) {
    const holdId = holdoutLemmas.get(lemma);
    if (holdId) {
      warnings.push(
        `cross-split lemma overlap: "${lemma}" appears in ${devId} (dev) and ${holdId} (holdout)`,
      );
    }
  }
  for (const [normText, devId] of devTexts) {
    const holdId = holdoutTexts.get(normText);
    if (holdId) {
      errors.push(
        `cross-split duplicate passage: ${devId} (dev) and ${holdId} (holdout)`,
      );
    }
  }

  if (options.checkPilotQuotas) {
    if (cases.length !== 40) {
      errors.push(`pilot dataset expected 40 cases, got ${cases.length}`);
    }
    if (bySplit.dev !== 20 || bySplit.holdout !== 20) {
      errors.push(
        `pilot dataset expected 20 dev / 20 holdout, got ${bySplit.dev} dev / ${bySplit.holdout} holdout`,
      );
    }
    for (const [category, quota] of Object.entries(PILOT_CATEGORY_QUOTAS) as [
      EvalCategory,
      { total: number; dev: number; holdout: number },
    ][]) {
      const catCases = cases.filter((c) => c.category === category);
      const devCount = catCases.filter((c) => c.split === "dev").length;
      const holdCount = catCases.filter((c) => c.split === "holdout").length;
      if (
        catCases.length !== quota.total ||
        devCount !== quota.dev ||
        holdCount !== quota.holdout
      ) {
        errors.push(
          `category ${category}: expected ${quota.total} (${quota.dev}/${quota.holdout}), got ${catCases.length} (${devCount}/${holdCount})`,
        );
      }
    }
  }

  return {
    valid: errors.length === 0,
    version: options.version ?? PILOT_DATASET_VERSION,
    hash: computeDatasetHash(cases),
    cases,
    errors,
    warnings,
    counts: {
      total: cases.length,
      bySplit,
      byCategory,
      byReviewStatus,
    },
  };
}

export async function loadPilotDataset(
  options: {
    devPath?: string;
    holdoutPath?: string;
    checkPilotQuotas?: boolean;
  } = {},
): Promise<DatasetValidationResult> {
  const devPath = options.devPath ?? resolve("evals/datasets/pilot-dev.jsonl");
  const holdoutPath =
    options.holdoutPath ?? resolve("evals/datasets/pilot-holdout.jsonl");
  const [devRaw, holdoutRaw] = await Promise.all([
    readFile(devPath, "utf8"),
    readFile(holdoutPath, "utf8"),
  ]);
  const devParsed = parseJsonl(devRaw, devPath);
  const holdoutParsed = parseJsonl(holdoutRaw, holdoutPath);
  const result = validateCases([...devParsed.rows, ...holdoutParsed.rows], {
    checkPilotQuotas: options.checkPilotQuotas ?? true,
    version: PILOT_DATASET_VERSION,
  });
  const errors = [
    ...devParsed.errors,
    ...holdoutParsed.errors,
    ...result.errors,
  ];
  return { ...result, errors, valid: errors.length === 0 };
}

export async function loadRecordedResponses(path: string) {
  const raw = await readFile(path, "utf8");
  return parseJsonl(raw, path);
}

/**
 * Reads only the dev split and returns the requested cases in manifest order.
 * Live runs use this so holdout text never enters the process that dispatches.
 */
export async function loadDevSubset(
  caseIds: readonly string[],
  devPath = resolve("evals/datasets/pilot-dev.jsonl"),
) {
  const parsed = parseJsonl(await readFile(devPath, "utf8"), devPath);
  const result = validateCases(parsed.rows, {
    checkPilotQuotas: false,
    version: PILOT_DATASET_VERSION,
  });
  const errors = [...parsed.errors, ...result.errors];
  const byId = new Map(result.cases.map((item) => [item.id, item]));
  const cases = caseIds.map((id) => byId.get(id));
  if (cases.some((item) => !item || item.split !== "dev"))
    errors.push("manifest references a case outside the dev split");
  if (new Set(caseIds).size !== caseIds.length)
    errors.push("manifest repeats a case ID");
  if (errors.length) throw new Error(errors.join("; "));
  const subset = cases as EvalCase[];
  return { cases: subset, subsetHash: computeDatasetHash(subset) };
}
