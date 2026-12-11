import type { AgentFailureKind } from "./agent-runtime.ts";

export type ExecutionOutcome = "ok" | "interrupted" | AgentFailureKind;

export type ExecutionScope = (
  | { analysisId: string }
  | { jobId: string }
  | { lookupId: string }
  | { readingId: string }
) & { operation?: string };

export interface ExecutionReport {
  provider: string;
  accountId: string;
  period?: string;
  operation?: string;
  executions: number;
  retries: number;
  errors: number;
  interrupted: number;
  durationMs: number;
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  reasoningTokens: number | null;
  cachedInputTokens: number | null;
  tokenSource: "provider" | "estimated" | "unavailable" | "mixed";
  tokenRecords: number;
}
