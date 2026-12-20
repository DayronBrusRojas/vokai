import { database } from "../../../storage/decks.ts";
import type {
  AgentTask,
  JobPin,
  ReasoningMode,
  Route,
  TaskRoute,
} from "../policy.ts";
import type {
  ConnectionRow,
  ConnectionPatch,
} from "../types/connection.types.ts";

const columns =
  "id, profile_ref, provider, name, attached, verified, enabled, last_checked, reasoning_mode, primary_agent, priority, model";

export async function connectionByRef(owner: string, ref: string) {
  const {
    rows: [row],
  } = await database().query<ConnectionRow>(
    `SELECT ${columns} FROM vokai_agent_pilot WHERE profile_ref=$2 AND owner_id=$1`,
    [owner, ref],
  );
  return row;
}

export async function listConnections(owner: string) {
  const { rows } = await database().query<ConnectionRow>(
    `SELECT ${columns} FROM vokai_agent_pilot WHERE owner_id=$1 ORDER BY priority, created_at, id`,
    [owner],
  );
  return rows;
}

/** Profiles already bound to any owner; used to hide unavailable profiles. */
export async function claimedProfiles() {
  const { rows } = await database().query<{ profile_ref: string }>(
    "SELECT profile_ref FROM vokai_agent_pilot",
  );
  return new Set(rows.map((row) => row.profile_ref));
}

/** Binds a profile to its first owner. Another owner gets no row back. */
export async function claimConnection(
  owner: string,
  ref: string,
  provider: string,
  label: string,
) {
  await database().query(
    `INSERT INTO vokai_agent_pilot (provider, owner_id, name, profile_ref, priority)
     SELECT $2, $1, $3, $4, coalesce(max(priority) + 10, 10)
       FROM vokai_agent_pilot WHERE owner_id=$1
     ON CONFLICT DO NOTHING`,
    [owner, provider, label, ref],
  );
  return connectionByRef(owner, ref);
}

export async function recordCheck(
  owner: string,
  ref: string,
  connected: boolean,
  attach: boolean,
) {
  await database().query(
    "UPDATE vokai_agent_pilot SET verified=$2, last_checked=now(), attached=attached OR ($2 AND $3) WHERE profile_ref=$4 AND owner_id=$1",
    [owner, connected, attach, ref],
  );
}

export async function invalidateSession(owner: string, ref: string) {
  await database().query(
    "UPDATE vokai_agent_pilot SET verified=false, last_checked=now() WHERE profile_ref=$2 AND owner_id=$1 AND attached",
    [owner, ref],
  );
}

/**
 * Two statements: a unique index allows one primary per owner, and a single
 * UPDATE swapping the flag could trip it row by row.
 */
export async function setPrimary(owner: string, ref: string) {
  await database().query(
    "UPDATE vokai_agent_pilot SET primary_agent=false WHERE owner_id=$1 AND primary_agent AND profile_ref<>$2",
    [owner, ref],
  );
  await database().query(
    "UPDATE vokai_agent_pilot SET primary_agent=attached WHERE owner_id=$1 AND profile_ref=$2",
    [owner, ref],
  );
}

export async function updateConnection(
  owner: string,
  ref: string,
  patch: ConnectionPatch,
) {
  await database().query(
    `UPDATE vokai_agent_pilot SET
       name=coalesce($3, name),
       reasoning_mode=coalesce($4, reasoning_mode),
       enabled=coalesce($5, enabled),
       model=CASE WHEN $6 THEN $7 ELSE model END
     WHERE owner_id=$1 AND profile_ref=$2 AND attached`,
    [
      owner,
      ref,
      patch.name ?? null,
      patch.mode ?? null,
      patch.enabled ?? null,
      patch.model !== undefined,
      patch.model ?? null,
    ],
  );
}

/** Applies a full order in one statement; refs of other owners are ignored. */
export async function reorderConnections(owner: string, refs: string[]) {
  await database().query(
    `UPDATE vokai_agent_pilot p SET priority=o.position * 10
       FROM unnest($2::text[]) WITH ORDINALITY AS o(ref, position)
      WHERE p.owner_id=$1 AND p.profile_ref=o.ref`,
    [owner, refs],
  );
}

export async function detachConnection(owner: string, ref: string) {
  await database().query(
    "UPDATE vokai_agent_pilot SET attached=false, verified=false, primary_agent=false, allow_local_alternative=false WHERE owner_id=$1 AND profile_ref=$2",
    [owner, ref],
  );
}

export async function listTaskRoutes(owner: string): Promise<TaskRoute[]> {
  const { rows } = await database().query<{
    task: AgentTask;
    connection_id: string;
    reasoning_mode: ReasoningMode | null;
  }>(
    "SELECT task, connection_id, reasoning_mode FROM vokai_agent_task_route WHERE owner_id=$1",
    [owner],
  );
  return rows
    .filter((row) => row.task && row.connection_id)
    .map((row) => ({
      task: row.task,
      connectionId: row.connection_id,
      mode: row.reasoning_mode ?? null,
    }));
}

/** The composite foreign key rejects a connection owned by someone else. */
export async function saveTaskRoute(
  owner: string,
  task: AgentTask,
  connectionId: string | null,
  mode: ReasoningMode | null,
) {
  if (!connectionId) {
    await database().query(
      "DELETE FROM vokai_agent_task_route WHERE owner_id=$1 AND task=$2",
      [owner, task],
    );
    return;
  }
  await database().query(
    `INSERT INTO vokai_agent_task_route (owner_id, task, connection_id, reasoning_mode)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (owner_id, task) DO UPDATE
       SET connection_id=EXCLUDED.connection_id, reasoning_mode=EXCLUDED.reasoning_mode, updated_at=now()`,
    [owner, task, connectionId, mode],
  );
}

export async function jobPin(
  owner: string,
  jobId: string,
): Promise<JobPin | undefined> {
  const {
    rows: [row],
  } = await database().query<{
    agent_connection_id?: string | null;
    agent_reasoning_mode?: ReasoningMode | null;
    agent_model?: string | null;
  }>(
    "SELECT agent_connection_id, agent_reasoning_mode, agent_model FROM vokai_deck WHERE owner_id=$1 AND id=$2",
    [owner, jobId],
  );
  if (!row?.agent_connection_id || !row.agent_reasoning_mode) return undefined;
  return {
    connectionId: row.agent_connection_id,
    mode: row.agent_reasoning_mode,
    model: row.agent_model ?? null,
  };
}

/** Writes the snapshot only once; a later claim cannot overwrite it. */
export async function pinJob(owner: string, jobId: string, route: Route) {
  const result = await database().query(
    `UPDATE vokai_deck SET agent_connection_id=$3, agent_reasoning_mode=$4, agent_model=$5, agent_route_reason=$6
      WHERE owner_id=$1 AND id=$2 AND agent_connection_id IS NULL`,
    [
      owner,
      jobId,
      route.connectionId ?? null,
      route.mode,
      route.model,
      route.reason,
    ],
  );
  return result.rowCount === 1;
}

/** Explicit owner action on a paused job whose pinned connection is gone. */
export async function releaseJobPin(owner: string, jobId: string) {
  await database().query(
    `UPDATE vokai_deck SET agent_connection_id=NULL, agent_reasoning_mode=NULL, agent_model=NULL, agent_route_reason=NULL
      WHERE owner_id=$1 AND id=$2`,
    [owner, jobId],
  );
}
