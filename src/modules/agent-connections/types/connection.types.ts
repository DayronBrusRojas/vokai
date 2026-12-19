import type { AgentProvider, ReasoningMode } from "../policy.ts";

export interface ConnectionRow {
  id: string;
  profile_ref: string;
  provider: AgentProvider;
  name: string;
  attached: boolean;
  verified: boolean;
  enabled: boolean;
  last_checked: string | null;
  reasoning_mode: ReasoningMode;
  primary_agent: boolean;
  priority: number;
  model: string | null;
}

export interface ConnectionPatch {
  name?: string;
  mode?: ReasoningMode;
  enabled?: boolean;
  /** `null` restores the harness default; `undefined` leaves it unchanged. */
  model?: string | null;
}

export type LoginKind = "code" | "device" | "operator";

export interface LoginAttempt {
  id: string;
  phase:
    | "preparing"
    | "waiting"
    | "verifying"
    | "connected"
    | "expired"
    | "cancelled"
    | "failed";
  url?: string;
  code?: string;
  expiresAt: number;
}

/** One owner connection as the Agent Manager shows it. */
export interface ConnectionView {
  id: string;
  ref: string;
  provider: AgentProvider;
  name: string;
  attached: boolean;
  verified: boolean;
  enabled: boolean;
  lastChecked: string | null;
  mode: ReasoningMode;
  model: string | null;
  primary: boolean;
  priority: number;
  /** This installation serves the profile right now. */
  serviceEnabled: boolean;
  /** The private service did not answer the status request. */
  serviceError: boolean;
  busy: boolean;
  attempt: LoginAttempt | null;
  loginKind: LoginKind;
  quotaSupported: boolean;
}

export interface ProfileOption {
  ref: string;
  provider: AgentProvider;
  label: string;
  loginKind: LoginKind;
}

export interface ActiveRoute {
  ref: string;
  name: string;
  provider: AgentProvider;
  mode: ReasoningMode;
  model: string | null;
  reason: string;
}

export interface AgentsView {
  enabled: boolean;
  connections: ConnectionView[];
  available: ProfileOption[];
  routes: { task: string; connectionId: string; mode: ReasoningMode | null }[];
  active: ActiveRoute | null;
  reader: ActiveRoute | null;
}
