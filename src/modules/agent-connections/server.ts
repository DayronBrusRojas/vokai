// Server-only entry for agent connections: routing, persistence and
// management use cases. Client components import `policy.ts` instead.
export {
  claimConnection,
  claimedProfiles,
  connectionByRef,
  detachConnection,
  invalidateSession,
  listConnections,
  listTaskRoutes,
  recordCheck,
  reorderConnections,
  saveTaskRoute,
  setPrimary,
  updateConnection,
} from "./data-access/connections.repository.ts";
export {
  connectionReady,
  connectionState,
  pinQueuedJob,
  refreshPinOnResume,
  resolveRoute,
} from "./services/routing.service.ts";
export type {
  ConnectionPatch,
  ConnectionRow,
} from "./types/connection.types.ts";
