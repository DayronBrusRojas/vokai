import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { resolvePromptSpec } from "../../prompts/registry.mjs";

export class BudgetExhaustedError extends Error {
  readonly consumed: number;
  readonly limit: number;
  constructor(consumed: number, limit: number) {
    super(
      `Pilot request budget exhausted (${consumed}/${limit}). Stopping before making another request.`,
    );
    this.name = "BudgetExhaustedError";
    this.consumed = consumed;
    this.limit = limit;
  }
}

export interface RequestBudget {
  readonly limit: number;
  readonly consumed: number;
  readonly remaining: number;
  readonly mode: "memory" | "persistent";
  readonly ledgerPath?: string;
}

export interface RequestBudgetOptions {
  /** Optional file path for crash/restart-safe synchronous ledger persistence. */
  ledgerPath?: string;
}

interface BudgetLedgerFile {
  limit: number;
  consumed: number;
  claims: Array<{ attemptNumber: number; label: string; timestamp: string }>;
}

/**
 * Hard, synchronous request counter shared across retries, repairs, concurrent
 * calls, and (when `ledgerPath` is set) runner restarts so an experiment can
 * never exceed its authorized cap.
 *
 * Without `ledgerPath`, state lives **in memory only** for the current process.
 */
export function createRequestBudget(
  maxRequests: number,
  options: RequestBudgetOptions = {},
) {
  if (!Number.isInteger(maxRequests) || maxRequests < 0 || maxRequests > 52) {
    throw new Error(
      `Pilot request budget must be an integer between 0 and 52 (got ${maxRequests}).`,
    );
  }
  const ledgerPath = options.ledgerPath;
  const mode: "memory" | "persistent" = ledgerPath ? "persistent" : "memory";
  let state: BudgetLedgerFile = { limit: maxRequests, consumed: 0, claims: [] };

  if (ledgerPath && existsSync(ledgerPath)) {
    const parsed = JSON.parse(
      readFileSync(ledgerPath, "utf8"),
    ) as Partial<BudgetLedgerFile>;
    if (
      !Number.isInteger(parsed.consumed) ||
      (parsed.consumed as number) < 0 ||
      !Number.isInteger(parsed.limit) ||
      (parsed.limit as number) < 0 ||
      (parsed.limit as number) > 52
    ) {
      throw new Error(`Invalid pilot budget ledger at ${ledgerPath}.`);
    }
    state = {
      limit: Math.min(maxRequests, parsed.limit as number),
      consumed: parsed.consumed as number,
      claims: Array.isArray(parsed.claims) ? parsed.claims : [],
    };
  }

  function persist() {
    if (!ledgerPath) return;
    mkdirSync(dirname(ledgerPath), { recursive: true });
    const tempPath = `${ledgerPath}.${randomUUID()}.tmp`;
    writeFileSync(tempPath, JSON.stringify(state, null, 2) + "\n", "utf8");
    renameSync(tempPath, ledgerPath);
  }

  return {
    claim(label: string) {
      if (state.consumed >= state.limit) {
        throw new BudgetExhaustedError(state.consumed, state.limit);
      }
      state.consumed += 1;
      const entry = {
        attemptNumber: state.consumed,
        label,
        timestamp: new Date().toISOString(),
      };
      state.claims.push(entry);
      // Persist BEFORE the HTTP request leaves the process so crashes still account for it.
      persist();
      return {
        attemptNumber: state.consumed,
        label,
        remaining: state.limit - state.consumed,
      };
    },
    snapshot(): RequestBudget {
      return {
        limit: state.limit,
        consumed: state.consumed,
        remaining: Math.max(0, state.limit - state.consumed),
        mode,
        ...(ledgerPath ? { ledgerPath } : {}),
      };
    },
  };
}

export interface LiveCaptureRecord {
  attemptNumber: number;
  label: string;
  taskId: string;
  promptVersion: string;
  templateHash: string;
  assembledHash: string | null;
  effectiveModel: string | null;
  latencyMs: number;
  httpStatus: number | null;
  ok: boolean;
  errorKind: string | null;
  rawData: unknown;
  tokenSource: "unavailable";
  totalTokens: null;
  timestamp: string;
}

export interface PilotTransportConfig {
  pilotUrl: string;
  pilotToken: string;
  preference?: "fast" | "balanced" | "advanced";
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
 * Executes a single authorized `/learn` request guarded by `budget`, capturing
 * raw output, errors, latency, model, and prompt hashes without ever logging
 * tokens, cookies, or secrets.
 */
export async function capturePilotLearnCall(input: {
  config: PilotTransportConfig;
  budget: ReturnType<typeof createRequestBudget>;
  label: string;
  taskId: string;
  data: unknown;
  outputSchema: Record<string, unknown>;
  expectedVersion?: string;
}): Promise<LiveCaptureRecord> {
  const spec = resolvePromptSpec(input.taskId, {
    expectedVersion: input.expectedVersion,
  });
  const claimed = input.budget.claim(input.label);
  const started = performance.now();
  const timestamp = new Date().toISOString();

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
        preference: input.config.preference ?? "fast",
        speculative: false,
      }),
      signal: AbortSignal.timeout(input.config.timeoutMs ?? 120_000),
      cache: "no-store",
      redirect: "error",
    });
    const latencyMs = Math.round(performance.now() - started);
    const body = (await response.json().catch(() => null)) as {
      data?: unknown;
      model?: unknown;
      error?: unknown;
      prompt?: {
        taskId?: unknown;
        version?: unknown;
        templateHash?: unknown;
        assembledHash?: unknown;
      };
    } | null;

    if (!response.ok || !body) {
      return {
        attemptNumber: claimed.attemptNumber,
        label: input.label,
        taskId: spec.taskId,
        promptVersion: spec.version,
        templateHash: spec.templateHash,
        assembledHash: null,
        effectiveModel: null,
        latencyMs,
        httpStatus: response.status,
        ok: false,
        errorKind:
          typeof body?.error === "string"
            ? body.error
            : `http_${response.status}`,
        rawData: null,
        tokenSource: "unavailable",
        totalTokens: null,
        timestamp,
      };
    }

    const promptMatch =
      body.prompt?.taskId === spec.taskId &&
      body.prompt?.version === spec.version &&
      body.prompt?.templateHash === spec.templateHash &&
      typeof body.prompt?.assembledHash === "string" &&
      /^[a-f0-9]{64}$/.test(body.prompt.assembledHash);

    return {
      attemptNumber: claimed.attemptNumber,
      label: input.label,
      taskId: spec.taskId,
      promptVersion: spec.version,
      templateHash: spec.templateHash,
      assembledHash:
        typeof body.prompt?.assembledHash === "string"
          ? body.prompt.assembledHash
          : null,
      effectiveModel:
        typeof body.model === "string" ? body.model.slice(0, 120) : null,
      latencyMs,
      httpStatus: response.status,
      ok: promptMatch,
      errorKind: promptMatch ? null : "prompt_trace_mismatch",
      rawData: promptMatch ? body.data : null,
      tokenSource: "unavailable",
      totalTokens: null,
      timestamp,
    };
  } catch (error) {
    return {
      attemptNumber: claimed.attemptNumber,
      label: input.label,
      taskId: spec.taskId,
      promptVersion: spec.version,
      templateHash: spec.templateHash,
      assembledHash: null,
      effectiveModel: null,
      latencyMs: Math.round(performance.now() - started),
      httpStatus: null,
      ok: false,
      errorKind:
        error instanceof Error && error.name === "TimeoutError"
          ? "timeout"
          : "unavailable",
      rawData: null,
      tokenSource: "unavailable",
      totalTokens: null,
      timestamp,
    };
  }
}
