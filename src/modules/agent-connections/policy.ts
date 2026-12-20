/**
 * Pure routing rules for agent connections. Safe in client and server code:
 * no persistence, network or UI imports.
 */
export const AGENT_PROVIDERS = ["antigravity", "codex", "claude"] as const;
export type AgentProvider = (typeof AGENT_PROVIDERS)[number];

export const REASONING_MODES = ["fast", "balanced", "advanced"] as const;
export type ReasoningMode = (typeof REASONING_MODES)[number];

export const AGENT_TASKS = ["generation", "reader", "translation"] as const;
export type AgentTask = (typeof AGENT_TASKS)[number];

export type RouteReason = "pinned" | "task" | "primary" | "order";

export const TASK_LABELS: Record<AgentTask, string> = {
  generation: "Mazos y análisis",
  reader: "Consultas del lector",
  translation: "Traducción literaria",
};

export const PROVIDER_LABELS: Record<AgentProvider, string> = {
  antigravity: "Antigravity",
  codex: "OpenAI Codex",
  claude: "Claude Code",
};

/**
 * Models a person can request per provider. Empty means the harness decides:
 * Antigravity picks by mode and reports a label, and `codex exec --json`
 * reports no model, so Vokai offers only the account default for both.
 * Claude Code accepts the aliases listed by its own `--help` (2.1.318).
 */
export const PROVIDER_MODELS: Record<
  AgentProvider,
  readonly { id: string; label: string }[]
> = {
  antigravity: [],
  codex: [],
  claude: [
    { id: "sonnet", label: "Sonnet" },
    { id: "opus", label: "Opus" },
    { id: "fable", label: "Fable" },
  ],
};

/** Requested effort. A harness may not offer or confirm this level. */
export const PROVIDER_EFFORTS: Record<
  AgentProvider,
  Record<ReasoningMode, string>
> = {
  antigravity: { fast: "low", balanced: "medium", advanced: "high" },
  codex: { fast: "low", balanced: "medium", advanced: "high" },
  claude: { fast: "low", balanced: "medium", advanced: "high" },
};

export function isAgentProvider(value: unknown): value is AgentProvider {
  return AGENT_PROVIDERS.includes(value as AgentProvider);
}

export function modelAllowed(provider: AgentProvider, model: string | null) {
  return (
    model === null ||
    PROVIDER_MODELS[provider].some((item) => item.id === model)
  );
}

/** Task family that decides which per-task route applies to an operation. */
export function taskForOperation(operation?: string): AgentTask {
  if (operation === "reader_chapter" || operation === "reader_paragraph")
    return "translation";
  if (operation?.startsWith("reader_") && operation !== "reader_deck")
    return "reader";
  return "generation";
}

export interface ConnectionState {
  id: string;
  ref: string;
  provider: AgentProvider;
  /** Attached, verified, enabled in Vokai and served by this installation. */
  ready: boolean;
  primary: boolean;
  priority: number;
  mode: ReasoningMode;
  model: string | null;
}

export interface TaskRoute {
  task: AgentTask;
  connectionId: string;
  mode: ReasoningMode | null;
}

export interface JobPin {
  connectionId: string;
  mode: ReasoningMode;
  model: string | null;
}

export interface Route {
  connectionId: string;
  ref: string;
  provider: AgentProvider;
  mode: ReasoningMode;
  model: string | null;
  reason: RouteReason;
}

export type RouteDecision =
  | { ok: true; route: Route }
  | { ok: false; reason: "pinned_unavailable" | "no_connection" };

const route = (
  connection: ConnectionState,
  reason: RouteReason,
  mode = connection.mode,
  model = connection.model,
): RouteDecision => ({
  ok: true,
  route: {
    connectionId: connection.id,
    ref: connection.ref,
    provider: connection.provider,
    mode,
    model,
    reason,
  },
});

/**
 * Chooses the connection for one piece of work. A pinned job keeps its
 * connection, mode and model or fails: it never moves to another account. New
 * work follows the task route, then the primary connection, then the owner's
 * order. Only ready connections on existing plans are candidates, so no
 * choice here can start metered spending or rotate accounts after a quota.
 */
export function chooseRoute(
  connections: readonly ConnectionState[],
  routes: readonly TaskRoute[],
  task: AgentTask,
  pin?: JobPin,
): RouteDecision {
  const ready = connections.filter((item) => item.ready);
  if (pin) {
    const pinned = ready.find((item) => item.id === pin.connectionId);
    return pinned
      ? route(pinned, "pinned", pin.mode, pin.model)
      : { ok: false, reason: "pinned_unavailable" };
  }
  const taskRoute = routes.find((item) => item.task === task);
  const routed = ready.find((item) => item.id === taskRoute?.connectionId);
  if (routed) return route(routed, "task", taskRoute?.mode ?? routed.mode);
  const primary = ready.find((item) => item.primary);
  if (primary) return route(primary, "primary");
  const [first] = [...ready].sort(
    (a, b) =>
      a.priority - b.priority ||
      AGENT_PROVIDERS.indexOf(a.provider) -
        AGENT_PROVIDERS.indexOf(b.provider) ||
      a.id.localeCompare(b.id),
  );
  return first ? route(first, "order") : { ok: false, reason: "no_connection" };
}
