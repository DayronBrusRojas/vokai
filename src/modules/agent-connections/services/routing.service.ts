import { AgentFailure } from "../../../domain/agent-runtime.ts";
import type { ExecutionScope } from "../../../domain/agent-usage.ts";
import { pilotEnabled } from "../../../agents/pilot-service.ts";
import {
  chooseRoute,
  isAgentProvider,
  taskForOperation,
  type ConnectionState,
  type Route,
} from "../policy.ts";
import {
  connectionByRef,
  jobPin,
  listConnections,
  listTaskRoutes,
  pinJob,
  releaseJobPin,
} from "../data-access/connections.repository.ts";
import type { ConnectionRow } from "../types/connection.types.ts";

export function connectionState(row: ConnectionRow): ConnectionState {
  const ref = row.profile_ref ?? row.provider;
  return {
    id: row.id,
    ref,
    provider: row.provider,
    ready:
      isAgentProvider(row.provider) &&
      Boolean(row.attached && row.verified) &&
      row.enabled !== false &&
      pilotEnabled(ref),
    primary: Boolean(row.primary_agent),
    priority: row.priority ?? 100,
    mode: row.reasoning_mode ?? "fast",
    model: row.model ?? null,
  };
}

/**
 * Resolves the connection for one operation. Deck jobs are pinned on first
 * resolution and then always resume on that connection, mode and model. If it
 * is no longer ready the job pauses as a session problem instead of moving.
 */
export async function resolveRoute(
  owner: string,
  scope?: ExecutionScope,
): Promise<Route> {
  const jobId = scope && "jobId" in scope ? scope.jobId : undefined;
  const [rows, routes, pin] = await Promise.all([
    listConnections(owner),
    listTaskRoutes(owner),
    jobId ? jobPin(owner, jobId) : Promise.resolve(undefined),
  ]);
  const decision = chooseRoute(
    rows.map(connectionState),
    routes,
    taskForOperation(scope?.operation),
    pin,
  );
  if (!decision.ok)
    throw new AgentFailure(
      "session",
      new Error(`No usable agent connection (${decision.reason})`),
    );
  if (jobId && !pin) {
    if (await pinJob(owner, jobId, decision.route)) return decision.route;
    // Another worker may have won the first-pin race. Always return the
    // persisted snapshot so this attempt cannot run on a route that the job
    // will not retain on its next claim.
    const persisted = await jobPin(owner, jobId);
    if (persisted) {
      const pinned = chooseRoute(
        rows.map(connectionState),
        [],
        "generation",
        persisted,
      );
      if (!pinned.ok)
        throw new AgentFailure(
          "session",
          new Error(
            `Pinned agent connection is unavailable (${pinned.reason})`,
          ),
        );
      return pinned.route;
    }
  }
  return decision.route;
}

/**
 * Resume is an explicit owner action. A pinned connection that is still ready
 * is kept. One that is gone is released so the job can be routed again, and
 * the new choice is recorded with its reason on the next claim.
 */
export async function refreshPinOnResume(owner: string, jobId: string) {
  const pin = await jobPin(owner, jobId);
  if (!pin) return;
  const rows = await listConnections(owner);
  const pinned = rows.find((row) => row.id === pin.connectionId);
  if (!pinned || !connectionState(pinned).ready)
    await releaseJobPin(owner, jobId);
}

export async function connectionReady(owner: string, ref: string) {
  const row = await connectionByRef(owner, ref);
  return row ? connectionState(row).ready : false;
}

/**
 * Snapshot for a job just queued. If routing fails here the job stays
 * unpinned and the worker pins it on the first claim.
 */
export async function pinQueuedJob(
  owner: string,
  jobId: string,
  operation: string,
) {
  await resolveRoute(owner, { jobId, operation }).catch(() => undefined);
}
