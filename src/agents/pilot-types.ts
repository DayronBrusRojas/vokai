export type PilotProvider = "antigravity" | "codex" | "claude";
/** Profile reference of a connection. Built-in profiles equal the provider. */
export type PilotService = string;

export interface PilotAccount {
  id: string;
  profile_ref: string;
  provider: PilotProvider;
  name: string;
  enabled: boolean;
  priority: number;
  model: string | null;
  attached: boolean;
  verified: boolean;
  last_checked: string | null;
  reasoning_mode: "fast" | "balanced" | "advanced";
  primary_agent: boolean;
}

export interface PilotQuota {
  checkedAt?: string;
  groups: {
    name: string;
    buckets: {
      window: string;
      remaining: number | null;
      resetsAt: string | null;
    }[];
  }[];
}

export interface PilotAttempt {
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
  /** One-time device code shown by the official Codex CLI. */
  code?: string;
  expiresAt: number;
}
