import { z } from "zod";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

export const LANGUAGE_BENCHMARK_VERSION = "language-2026.1";

export type LanguageTask =
  | "translation"
  | "dialogue"
  | "literary_ambiguity"
  | "idiom"
  | "repeated_forms"
  | "polysemy"
  | "phrasal_verb"
  | "vocabulary_level"
  | "context"
  | "detail_omission"
  | "flashcard_example";

export type DecisionClass = "deterministic" | "heuristic" | "human";
export const responseSchema = z.strictObject({
  caseId: z.string().min(1),
  translation: z.string().optional(),
  targetMeaning: z.string().optional(),
  targetOccurrences: z
    .array(
      z.strictObject({
        start: z.int(),
        end: z.int(),
        meaning: z.string().optional(),
      }),
    )
    .optional(),
  vocabularyLevel: z.string().optional(),
  example: z.string().optional(),
  note: z.string().optional(),
  rejected: z.boolean().optional(),
});
export type Response = z.infer<typeof responseSchema>;

export type LanguageCase = {
  id: string;
  task: LanguageTask;
  source: "original" | "pilot-dev";
  pilotCaseId?: string;
  text: string;
  target?: string;
  context?: string;
  expected: {
    meanings?: string[];
    translationMustPreserve?: string[];
    translationMustNotInvent?: string[];
    occurrences?: Array<{ start: number; end: number; meaning?: string }>;
    level?: string;
    exampleMustContain?: string[];
    exampleMustNotContain?: string[];
    humanReview: string[];
  };
  fixture: Response;
};

export type LanguageMetric = {
  caseId: string;
  task: LanguageTask;
  deterministic: { pass: number; checks: number; failures: string[] };
  heuristic: { pass: number; checks: number; flags: string[] };
  human: { required: true; questions: string[] };
};

export type LanguageBenchmarkReport = {
  version: string;
  cases: number;
  responseCount: number;
  coverage: { answered: number; rejected: number; omitted: number };
  metrics: LanguageMetric[];
  repeatedOccurrences: {
    expected: number;
    matched: number;
    omitted: number;
    wrongInputAssociation: number;
    wrongMeaningAssociation: number;
    omissionRate: number | null;
    inputAssociationErrorRate: number | null;
    meaningAssociationErrorRate: number | null;
  };
  deterministic: { pass: number; checks: number; rate: number | null };
  heuristic: { pass: number; checks: number; rate: number | null };
  humanReviewRequired: number;
};

function validateCase(value: unknown, line: number): LanguageCase {
  if (!value || typeof value !== "object")
    throw new Error(`line ${line}: expected object`);
  const c = value as Partial<LanguageCase>;
  if (!c.id || !c.task || !c.text || !c.expected || !c.fixture)
    throw new Error(`line ${line}: missing required fields`);
  const tasks: LanguageTask[] = [
    "translation",
    "dialogue",
    "literary_ambiguity",
    "idiom",
    "repeated_forms",
    "polysemy",
    "phrasal_verb",
    "vocabulary_level",
    "context",
    "detail_omission",
    "flashcard_example",
  ];
  if (!tasks.includes(c.task)) throw new Error(`${c.id}: invalid task`);
  responseSchema.parse(c.fixture);
  if (c.fixture.caseId !== c.id)
    throw new Error(`${c.id}: fixture caseId mismatch`);
  if (c.source !== "original" && c.source !== "pilot-dev")
    throw new Error(`${c.id}: invalid source provenance`);
  if (c.source === "pilot-dev" && !c.pilotCaseId)
    throw new Error(`${c.id}: pilot-dev source requires pilotCaseId`);
  if (
    !Array.isArray(c.expected.humanReview) ||
    c.expected.humanReview.length === 0
  )
    throw new Error(`${c.id}: humanReview questions are required`);
  for (const occurrence of c.expected.occurrences ?? []) {
    if (
      !Number.isInteger(occurrence.start) ||
      !Number.isInteger(occurrence.end) ||
      occurrence.start < 0 ||
      occurrence.end <= occurrence.start ||
      occurrence.end > c.text.length
    )
      throw new Error(`${c.id}: invalid UTF-16 occurrence span`);
    if (c.target && c.text.slice(occurrence.start, occurrence.end) !== c.target)
      throw new Error(`${c.id}: occurrence span does not match target`);
  }
  return c as LanguageCase;
}

export async function loadLanguageCases(
  path = resolve("evals/datasets/language-2026.1.jsonl"),
) {
  const raw = await readFile(path, "utf8");
  const rows = raw.split(/\r?\n/).filter((line) => line.trim());
  const cases = rows.map((line, index) => {
    try {
      return validateCase(JSON.parse(line), index + 1);
    } catch (error) {
      throw new Error(
        `${path}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  });
  const ids = new Set<string>();
  for (const item of cases) {
    if (ids.has(item.id)) throw new Error(`duplicate case id: ${item.id}`);
    ids.add(item.id);
  }
  return cases;
}

export { replayLanguageBenchmark } from "./language-scoring.ts";

export async function validatePilotReferences(
  cases: readonly LanguageCase[],
  path = resolve("evals/datasets/pilot-dev.jsonl"),
) {
  const rows = (await readFile(path, "utf8"))
    .split(/\r?\n/)
    .filter(Boolean)
    .map(
      (line) => JSON.parse(line) as { id: string; split: string; text: string },
    );
  const byId = new Map(rows.map((row) => [row.id, row]));
  for (const item of cases.filter((c) => c.source === "pilot-dev")) {
    const source = byId.get(item.pilotCaseId!);
    if (!source || source.split !== "dev")
      throw new Error(
        `${item.id}: pilot reference is not present in dev corpus`,
      );
    if (source.text !== item.text)
      throw new Error(
        `${item.id}: text differs from referenced pilot dev case`,
      );
  }
  return {
    checked: cases.filter((c) => c.source === "pilot-dev").length,
    source: "pilot-dev only",
  };
}

export function languageInput({
  id,
  task,
  text,
  target,
  context,
  expected,
}: LanguageCase) {
  return {
    caseId: id,
    task,
    text,
    target,
    context,
    spans: expected.occurrences?.map(({ start, end }) => ({ start, end })),
  };
}
