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
export {
  agentsView,
  ConnectionError,
  LOGIN_KIND,
  runAgentAction,
} from "./services/management.service.ts";
export {
  agentActionSchema,
  type AgentAction,
} from "./schemas/connection.schema.ts";
export type {
  AgentsView,
  ConnectionView,
  ConnectionPatch,
  ConnectionRow,
} from "./types/connection.types.ts";
