import {
  assembleAuthoritativePrompt,
  MINING_EVAL_TASKS,
  resolvePromptSpec,
} from "../../prompts/registry.mjs";
import type { Budget } from "./budget-ledger.ts";

export {
  BudgetExhaustedError,
  createRequestBudget,
  GLOBAL_REQUEST_CEILING,
  LedgerLockedError,
  UnreconciledAttemptError,
  type RequestBudget,
} from "./budget-ledger.ts";

export type LiveErrorKind =
  | "prompt_trace_mismatch"
  | "schema_invalid"
  | "timeout"
  | "unavailable"
  | string;

export interface LiveCaptureRecord {
  attemptNumber: number;
  label: string;
  provider: string | null;
  harness: string | null;
  harnessVersion: string | null;
  taskId: string;
  promptVersion: string;
  templateHash: string;
  /** Hash Vokai computed locally for these instructions and this schema. */
  expectedAssembledHash: string;
  /** Hash the agent service reported; kept even when it does not match. */
  assembledHash: string | null;
  requestedPreference: "fast" | "balanced" | "advanced";
  requestedModel: string | null;
  effectiveModel: string | null;
  reportedEffort: string | null;
  /** Measured from dispatch until the response body was fully read. */
  latencyMs: number;
  httpStatus: number | null;
  transportOk: boolean;
  traceMatch: boolean;
  /** `null` when the caller supplied no validator. */
  schemaValid: boolean | null;
  ok: boolean;
  errorKind: LiveErrorKind | null;
  rawData: unknown;
  tokenSource: "provider" | "unavailable";
  inputTokens: number | null;
  outputTokens: number | null;
  totalTokens: number | null;
  timestamp: string;
}

export interface PilotTransportConfig {
  pilotUrl: string;
  pilotToken: string;
  preference?: "fast" | "balanced" | "advanced";
  /** Model alias requested from the harness; `undefined` keeps its default. */
  model?: string;
  timeoutMs?: number;
}

/**
 * Checks whether the configured pilot service responds to `GET /activity`
 * without consuming any model inference request.
 */
export async function checkPilotAvailability(config: PilotTransportConfig) {
  try {
    const response = await fetch(new URL("/activity", config.pilotUrl), {
      method: "GET",
      headers: { Authorization: `Bearer ${config.pilotToken}` },
      signal: AbortSignal.timeout(config.timeoutMs ?? 4_000),
      cache: "no-store",
      redirect: "error",
    });
    if (!response.ok) {
      return { reachable: false, busy: null, status: response.status };
    }
    const json = (await response.json()) as { busy?: unknown };
    if (typeof json?.busy !== "boolean")
      return { reachable: false, busy: null, status: response.status };
    return {
      reachable: true,
      busy: Boolean(json.busy),
      status: response.status,
    };
  } catch {
    return { reachable: false, busy: null, status: null };
  }
}

/**
 * Asks the service whether its official CLI has a session (`POST /check`).
 * The adapters answer from `login status`, `auth status` or an ACP session
 * without a prompt, so no inference is consumed and no budget is claimed.
 */
export async function checkPilotSession(config: PilotTransportConfig) {
  try {
    const response = await fetch(new URL("/check", config.pilotUrl), {
      method: "POST",
      headers: { Authorization: `Bearer ${config.pilotToken}` },
      signal: AbortSignal.timeout(config.timeoutMs ?? 20_000),
      cache: "no-store",
      redirect: "error",
    });
    const body = await response.json().catch(() => null);
    return {
      connected: response.ok && body?.connected === true,
      status: response.status,
    };
  } catch {
    return { connected: false, status: null };
  }
}

const count = (value: unknown) =>
  Number.isInteger(value) && (value as number) >= 0 ? (value as number) : null;
const text = (value: unknown, max = 120) =>
  typeof value === "string" && value ? value.slice(0, max) : null;

interface LearnBody {
  data?: unknown;
  model?: unknown;
  effort?: unknown;
  error?: unknown;
  harness?: { name?: unknown; version?: unknown };
  usage?: {
    inputTokens?: unknown;
    outputTokens?: unknown;
    totalTokens?: unknown;
  };
  prompt?: {
    taskId?: unknown;
    version?: unknown;
    templateHash?: unknown;
    assembledHash?: unknown;
  };
}

/**
 * Executes a single authorized `/learn` request guarded by `budget`. The
 * record separates transport, exact prompt trace and schema validity: a
 * service answering HTTP 200 earns nothing unless the instructions it reports
 * are the ones Vokai assembled for this schema.
 */
export async function capturePilotLearnCall(input: {
  config: PilotTransportConfig;
  budget: Budget;
  label: string;
  taskId: string;
  data: unknown;
  outputSchema: Record<string, unknown>;
  expectedVersion?: string;
  provider?: string;
  validate?: (data: unknown) => boolean;
}): Promise<LiveCaptureRecord> {
  const tasks =
    input.taskId === "vocabularyIndexed" ? MINING_EVAL_TASKS : undefined;
  const spec = resolvePromptSpec(input.taskId, {
    tasks,
    expectedVersion: input.expectedVersion,
  });
  const expected = assembleAuthoritativePrompt({
    tasks,
    taskId: spec.taskId,
    requestedVersion: spec.version,
    requestedTemplateHash: spec.templateHash,
    outputSchema: input.outputSchema as {
      properties?: Record<string, unknown>;
    },
    serializedInput: "",
  });
  if (!expected.ok)
    throw new Error(
      `Prompt assembly failed before dispatch: ${expected.reason}`,
    );
  const claimed = input.budget.claim(input.label, input.provider);
  const started = performance.now();
  const preference = input.config.preference ?? "fast";
  const base = {
    attemptNumber: claimed.attemptNumber,
    label: input.label,
    provider: input.provider ?? null,
    taskId: spec.taskId,
    promptVersion: spec.version,
    templateHash: spec.templateHash,
    expectedAssembledHash: expected.trace.assembledHash,
    requestedPreference: preference,
    requestedModel: input.config.model ?? null,
    timestamp: new Date().toISOString(),
  };
  const failure = (
    errorKind: string,
    httpStatus: number | null,
    body: LearnBody | null = null,
  ): LiveCaptureRecord => ({
    ...base,
    harness: text(body?.harness?.name),
    harnessVersion: text(body?.harness?.version),
    assembledHash: text(body?.prompt?.assembledHash, 64),
    effectiveModel: text(body?.model),
    reportedEffort: text(body?.effort, 20),
    latencyMs: Math.round(performance.now() - started),
    httpStatus,
    transportOk: httpStatus !== null && httpStatus < 400,
    traceMatch: false,
    schemaValid: null,
    ok: false,
    errorKind,
    rawData: null,
    tokenSource: "unavailable",
    inputTokens: null,
    outputTokens: null,
    totalTokens: null,
  });

  let record: LiveCaptureRecord;
  try {
    const response = await fetch(new URL("/learn", input.config.pilotUrl), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.config.pilotToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        kind: spec.taskId,
        promptVersion: spec.version,
        templateHash: spec.templateHash,
        data: input.data,
        outputSchema: input.outputSchema,
        preference,
        ...(input.config.model ? { model: input.config.model } : {}),
        speculative: false,
      }),
      signal: AbortSignal.timeout(input.config.timeoutMs ?? 180_000),
      cache: "no-store",
      redirect: "error",
    });
    const raw = await response.text();
    let body: LearnBody | null = null;
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed))
        body = parsed as LearnBody;
    } catch {
      body = null;
    }
    if (!response.ok || !body) {
      record = failure(
        typeof body?.error === "string"
          ? body.error
          : `http_${response.status}`,
        response.status,
        body,
      );
    } else {
      const traceMatch =
        body.prompt?.taskId === spec.taskId &&
        body.prompt?.version === spec.version &&
        body.prompt?.templateHash === spec.templateHash &&
        body.prompt?.assembledHash === expected.trace.assembledHash;
      const schemaValid =
        traceMatch && input.validate ? input.validate(body.data) : null;
      const usage = {
        inputTokens: count(body.usage?.inputTokens),
        outputTokens: count(body.usage?.outputTokens),
        totalTokens: count(body.usage?.totalTokens),
      };
      const reported = Object.values(usage).some((value) => value !== null);
      record = {
        ...failure("", response.status, body),
        traceMatch,
        schemaValid,
        ok: traceMatch && schemaValid !== false,
        errorKind: !traceMatch
          ? "prompt_trace_mismatch"
          : schemaValid === false
            ? "schema_invalid"
            : null,
        rawData: traceMatch ? body.data : null,
        tokenSource: reported ? "provider" : "unavailable",
        ...usage,
      };
    }
  } catch (error) {
    record = failure(
      error instanceof Error && error.name === "TimeoutError"
        ? "timeout"
        : "unavailable",
      null,
    );
  }
  input.budget.settle(claimed, { ok: record.ok, errorKind: record.errorKind });
  return record;
}
