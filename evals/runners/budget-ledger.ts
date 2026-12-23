import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { hostname } from "node:os";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";

/** Hard ceiling approved by the founder for all live studies together. */
export const GLOBAL_REQUEST_CEILING = 148;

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

/** A previous attempt left no outcome: it may have reached the provider. */
export class UnreconciledAttemptError extends Error {
  readonly attempts: number[];
  constructor(attempts: number[]) {
    super(
      `Attempts ${attempts.join(", ")} have no recorded outcome. Reconcile them explicitly before another request; they stay counted and are never replayed.`,
    );
    this.name = "UnreconciledAttemptError";
    this.attempts = attempts;
  }
}

export class LedgerLockedError extends Error {
  constructor(path: string) {
    super(`Another live runner owns ${path}. Only one process may spend it.`);
    this.name = "LedgerLockedError";
  }
}

export interface RequestBudget {
  readonly limit: number;
  readonly consumed: number;
  readonly remaining: number;
  readonly mode: "memory" | "persistent";
  readonly ledgerPath?: string;
}

export interface LedgerClaim {
  attemptNumber: number;
  label: string;
  timestamp: string;
  provider?: string;
  /** Matching claim in the enclosing ledger, so both can be reconciled. */
  parentAttempt?: number;
  outcome?: "ok" | "failed" | "reconciled" | "legacy";
  errorKind?: string | null;
  settledAt?: string;
}

interface LedgerFile {
  version: 2;
  limit: number;
  consumed: number;
  claims: LedgerClaim[];
}

export interface RequestBudgetOptions {
  /** File path for crash/restart-safe synchronous ledger persistence. */
  ledgerPath?: string;
  /** Enclosing budget (for example the global ceiling) charged on every claim. */
  parent?: Budget;
}

export interface ClaimTicket {
  attemptNumber: number;
  parentAttempt?: number;
  label: string;
  remaining: number;
}

export interface Budget {
  claim(label: string, provider?: string): ClaimTicket;
  settle(
    claimed: { attemptNumber: number; parentAttempt?: number },
    outcome: { ok: boolean; errorKind?: string | null },
  ): void;
  reconcile(attemptNumber: number, note: string): void;
  pending(): number[];
  claims(): readonly LedgerClaim[];
  snapshot(): RequestBudget;
  release(): void;
}

function processAlive(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

/**
 * Takes an exclusive lock file. A lock left by a dead process on this host is
 * replaced. A lock written by another host or container cannot be checked,
 * since process IDs are not shared, so it is always treated as held.
 */
function acquireLock(ledgerPath: string) {
  const lockPath = `${ledgerPath}.lock`;
  const host = hostname();
  const owner = `${host}:${process.pid}:${randomUUID()}`;
  mkdirSync(dirname(lockPath), { recursive: true });
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      writeFileSync(lockPath, owner, { flag: "wx" });
      const release = () => {
        try {
          if (readFileSync(lockPath, "utf8") === owner) unlinkSync(lockPath);
        } catch {
          // Already released.
        }
      };
      process.once("exit", release);
      return () => {
        process.off("exit", release);
        release();
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      const [lockHost, lockPid] = readFileSync(lockPath, "utf8").split(":");
      const pid = Number(lockPid);
      if (
        lockHost !== host ||
        !Number.isInteger(pid) ||
        pid <= 0 ||
        processAlive(pid)
      )
        throw new LedgerLockedError(ledgerPath);
      unlinkSync(lockPath);
    }
  }
  throw new LedgerLockedError(ledgerPath);
}

/** Reads a ledger and refuses anything inconsistent instead of guessing. */
function readLedger(ledgerPath: string, maxRequests: number): LedgerFile {
  const invalid = () =>
    new Error(`Invalid pilot budget ledger at ${ledgerPath}.`);
  let parsed: Partial<Omit<LedgerFile, "version">> & { version?: number };
  try {
    parsed = JSON.parse(readFileSync(ledgerPath, "utf8"));
  } catch {
    throw invalid();
  }
  if (!parsed || (parsed.version !== 1 && parsed.version !== 2))
    throw invalid();
  const { consumed, limit, claims } = parsed;
  if (
    !Number.isInteger(consumed) ||
    !Number.isInteger(limit) ||
    (consumed as number) < 0 ||
    (limit as number) < 0 ||
    (limit as number) > GLOBAL_REQUEST_CEILING ||
    !Array.isArray(claims) ||
    claims.length !== consumed ||
    claims.some(
      (claim, index) =>
        !claim ||
        claim.attemptNumber !== index + 1 ||
        typeof claim.label !== "string" ||
        (claim.outcome !== undefined &&
          !["ok", "failed", "reconciled", "legacy"].includes(claim.outcome)) ||
        (claim.parentAttempt !== undefined &&
          (!Number.isInteger(claim.parentAttempt) ||
            claim.parentAttempt < 1 ||
            claim.parentAttempt > GLOBAL_REQUEST_CEILING)),
    )
  )
    throw invalid();
  // Version 1 ledgers recorded no outcomes; their claims were settled by the
  // run that wrote them and are kept as legacy entries.
  const legacy = parsed.version !== 2;
  return {
    version: 2,
    limit: Math.min(maxRequests, limit as number),
    consumed: consumed as number,
    claims: (claims as LedgerClaim[]).map((claim) =>
      legacy && !claim.outcome ? { ...claim, outcome: "legacy" } : claim,
    ),
  };
}

/**
 * Hard, synchronous request counter shared across retries, repairs, concurrent
 * calls and (with `ledgerPath`) runner restarts so an experiment can never
 * exceed its authorized cap. A persistent ledger is owned by one process at a
 * time, records each outcome before the next request and blocks after a crash
 * until the uncertain attempt is reconciled without replaying it.
 */
export function createRequestBudget(
  maxRequests: number,
  options: RequestBudgetOptions = {},
): Budget {
  if (
    !Number.isInteger(maxRequests) ||
    maxRequests < 0 ||
    maxRequests > GLOBAL_REQUEST_CEILING
  ) {
    throw new Error(
      `Pilot request budget must be an integer between 0 and ${GLOBAL_REQUEST_CEILING} (got ${maxRequests}).`,
    );
  }
  const { ledgerPath, parent } = options;
  const mode: "memory" | "persistent" = ledgerPath ? "persistent" : "memory";
  const unlock = ledgerPath ? acquireLock(ledgerPath) : () => {};
  let released = false;
  function release() {
    if (released) return;
    released = true;
    unlock();
  }
  function requireOwner() {
    if (released) throw new Error("Pilot budget already released.");
  }
  let state: LedgerFile = {
    version: 2,
    limit: maxRequests,
    consumed: 0,
    claims: [],
  };
  try {
    if (ledgerPath && existsSync(ledgerPath))
      state = readLedger(ledgerPath, maxRequests);
  } catch (error) {
    release();
    throw error;
  }

  function persist() {
    if (!ledgerPath) return;
    mkdirSync(dirname(ledgerPath), { recursive: true });
    const tempPath = `${ledgerPath}.${randomUUID()}.tmp`;
    writeFileSync(tempPath, JSON.stringify(state, null, 2) + "\n", "utf8");
    renameSync(tempPath, ledgerPath);
  }

  const unsettled = () =>
    state.claims
      .filter((claim) => !claim.outcome)
      .map((claim) => claim.attemptNumber);
  const pendingAtStart = new Set(unsettled());

  function find(attemptNumber: number) {
    const claim = state.claims[attemptNumber - 1];
    if (!claim) throw new Error(`Unknown attempt ${attemptNumber}.`);
    return claim;
  }

  const budget: Budget = {
    claim(label, provider) {
      requireOwner();
      // Only attempts interrupted by an earlier process are uncertain; claims
      // still in flight inside this process settle on their own.
      const stale = [...pendingAtStart].filter(
        (attempt) => !find(attempt).outcome,
      );
      if (stale.length) throw new UnreconciledAttemptError(stale);
      if (state.consumed >= state.limit)
        throw new BudgetExhaustedError(state.consumed, state.limit);
      const parentClaim = parent?.claim(label, provider);
      state.consumed += 1;
      state.claims.push({
        attemptNumber: state.consumed,
        label,
        timestamp: new Date().toISOString(),
        ...(provider ? { provider } : {}),
        ...(parentClaim ? { parentAttempt: parentClaim.attemptNumber } : {}),
      });
      // Persist BEFORE the request leaves the process so crashes still count it.
      persist();
      return {
        attemptNumber: state.consumed,
        parentAttempt: parentClaim?.attemptNumber,
        label,
        remaining: state.limit - state.consumed,
      };
    },
    /** Records the outcome of an attempt before the runner sends the next one. */
    settle(
      claimed: { attemptNumber: number; parentAttempt?: number },
      outcome: { ok: boolean; errorKind?: string | null },
    ) {
      requireOwner();
      const claim = find(claimed.attemptNumber);
      if (claim.outcome || pendingAtStart.has(claim.attemptNumber))
        throw new Error("Cannot settle a previous or completed attempt.");
      if (claim.parentAttempt !== claimed.parentAttempt)
        throw new Error("Mismatched parent attempt.");
      claim.outcome = outcome.ok ? "ok" : "failed";
      claim.errorKind = outcome.errorKind ?? null;
      claim.settledAt = new Date().toISOString();
      persist();
      if (parent && claimed.parentAttempt)
        parent.settle({ attemptNumber: claimed.parentAttempt }, outcome);
    },
    /**
     * Marks an interrupted attempt as counted without sending it again, in
     * this ledger and in the enclosing one.
     */
    reconcile(attemptNumber: number, note: string) {
      requireOwner();
      const claim = find(attemptNumber);
      if (!claim.outcome && !pendingAtStart.has(attemptNumber))
        throw new Error("Cannot reconcile an in-flight attempt.");
      if (parent && claim.parentAttempt)
        parent.reconcile(claim.parentAttempt, note);
      if (claim.outcome) return;
      claim.outcome = "reconciled";
      claim.errorKind = note.slice(0, 120);
      claim.settledAt = new Date().toISOString();
      persist();
    },
    pending: () => unsettled(),
    claims: (): readonly LedgerClaim[] => state.claims.map((c) => ({ ...c })),
    snapshot(): RequestBudget {
      return {
        limit: state.limit,
        consumed: state.consumed,
        remaining: Math.max(0, state.limit - state.consumed),
        mode,
        ...(ledgerPath ? { ledgerPath } : {}),
      };
    },
    release,
  };
  return budget;
}

/** Floor for serialized live dispatch only. Reconciliation must still work. */
export function requireBenchmarkCheckpoint(parent: Budget) {
  if (parent.snapshot().consumed < 47 || parent.pending().length) {
    parent.release();
    throw Error(
      "Stale or unreconciled global ledger. Use the central 2026 checkpoint.",
    );
  }
}
