import {
  AgentFailure,
  type AgentFailureKind,
} from "../domain/agent-runtime.ts";
import type { PilotProvider } from "./pilot-types.ts";

/** Private agent services. Each runs the provider's official CLI in its own container. */
export const pilotServices = {
  antigravity: {
    label: "Antigravity",
    url: "http://antigravity:3812",
    env: "VOKAI_AGENT_PILOT_URL",
  },
  codex: {
    label: "OpenAI Codex",
    url: "http://codex:3813",
    env: "VOKAI_CODEX_PILOT_URL",
  },
  claude: {
    label: "Claude Code",
    url: "http://claude:3814",
    env: "VOKAI_CLAUDE_PILOT_URL",
  },
} as const;

export interface PilotProfile {
  /** Opaque reference stored with the connection; never supplied by a user. */
  ref: string;
  provider: PilotProvider;
  label: string;
  url: string | undefined;
  /** Built-in profiles must use their fixed private URL on a public origin. */
  fixedUrl?: string;
}

/**
 * Operator-provisioned profiles: one per built-in service plus any extra
 * isolated service declared as `ref=provider@http://service:port` in
 * `VOKAI_AGENT_PROFILES`. Each entry needs its own container and volume.
 */
export function pilotProfiles(): PilotProfile[] {
  const builtIn = (Object.keys(pilotServices) as PilotProvider[]).map(
    (provider) => ({
      ref: provider,
      provider,
      label: pilotServices[provider].label,
      url: process.env[pilotServices[provider].env] || undefined,
      fixedUrl: pilotServices[provider].url as string,
    }),
  );
  const extra = (process.env.VOKAI_AGENT_PROFILES ?? "")
    .split(",")
    .map((item) =>
      item
        .trim()
        .match(
          /^([a-z][a-z0-9-]{1,30})=([a-z]+)@(https?:\/\/(?:[a-z][a-z0-9-]*|127\.0\.0\.1):\d{2,5})$/,
        ),
    )
    .flatMap((match) => {
      if (!match || !Object.hasOwn(pilotServices, match[2])) return [];
      if (builtIn.some((item) => item.ref === match[1])) return [];
      const provider = match[2] as PilotProvider;
      return [
        {
          ref: match[1],
          provider,
          label: `${pilotServices[provider].label} · ${match[1]}`,
          url: match[3],
        },
      ];
    });
  return [...builtIn, ...extra];
}

export function pilotProfile(ref: string): PilotProfile | undefined {
  return pilotProfiles().find((item) => item.ref === ref);
}

/** Without a profile, reports whether any private agent service is enabled. */
export function pilotEnabled(service?: string): boolean {
  if (!service) return pilotProfiles().some((item) => pilotEnabled(item.ref));
  const profile = pilotProfile(service);
  const origin = process.env.VOKAI_AGENT_PILOT_ORIGIN;
  const url = profile?.url;
  const token = process.env.VOKAI_AGENT_PILOT_TOKEN;
  if (!profile || !origin || !url || !token || token.length < 32) return false;
  try {
    return (
      (["http://localhost", "http://127.0.0.1", "http://[::1]"].includes(
        new URL(origin).origin.replace(/:\d+$/, ""),
      ) ||
        (new URL(origin).protocol === "https:" &&
          process.env.VOKAI_SECURE_COOKIE === "1" &&
          /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(
            process.env.VOKAI_PERSONAL_WORKSPACE_ID ?? "",
          ) &&
          (profile.fixedUrl === undefined || url === profile.fixedUrl))) &&
      new URL(origin).origin === origin &&
      /^https?:$/.test(new URL(url).protocol)
    );
  } catch {
    return false;
  }
}

export function pilotRequestAllowed(request: Request) {
  if (!pilotEnabled()) return false;
  const origin = process.env.VOKAI_AGENT_PILOT_ORIGIN;
  if (request.headers.get("host") !== new URL(origin!).host) return false;
  const site = request.headers.get("sec-fetch-site");
  const supplied = request.headers.get("origin");
  if (site && site !== "same-origin") return false;
  return supplied ? supplied === origin : site === "same-origin";
}

export class PilotBusyError extends AgentFailure {
  constructor(cause?: unknown) {
    super("busy", cause);
    this.name = "PilotBusyError";
  }
}

export async function pilotCall<T>(
  path: string,
  method: "GET" | "POST",
  body?: unknown,
  signal?: AbortSignal,
  service: string = "antigravity",
): Promise<T> {
  if (!pilotEnabled(service)) throw new AgentFailure("session");
  const timeoutSignal = signal ? undefined : AbortSignal.timeout(20_000);
  const requestSignal = signal ?? timeoutSignal!;
  let response: Response;
  try {
    response = await fetch(new URL(path, pilotProfile(service)!.url), {
      method,
      headers: {
        Authorization: `Bearer ${process.env.VOKAI_AGENT_PILOT_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: requestSignal,
      cache: "no-store",
      redirect: "error",
    });
  } catch (error) {
    if (
      timeoutSignal?.aborted ||
      (error instanceof Error && error.name === "TimeoutError") ||
      (signal?.aborted &&
        signal.reason instanceof Error &&
        signal.reason.name === "TimeoutError")
    ) {
      throw new AgentFailure("timeout", error);
    }
    if (
      signal?.aborted ||
      (error instanceof Error && error.name === "AbortError")
    ) {
      throw new AgentFailure("cancelled", error);
    }
    const code =
      (error as { cause?: { code?: string }; code?: string } | null)?.cause
        ?.code ??
      (error as { code?: string } | null)?.code ??
      "";
    const detail = `${error instanceof Error ? error.message : ""} ${code}`;
    if (
      error instanceof TypeError ||
      /ECONNREFUSED|ECONNRESET|ENOTFOUND|EAI_AGAIN|UND_ERR|fetch failed/i.test(
        detail,
      )
    ) {
      throw new AgentFailure("network", error);
    }
    throw new AgentFailure("unavailable", error);
  }

  let rawText = "";
  let parsed: Record<string, unknown> | undefined;
  let parseError: unknown;
  try {
    rawText = await response.text();
    const candidate = JSON.parse(rawText) as unknown;
    // `GET /login` answers `null` when no sign-in attempt exists.
    if (candidate === null && response.ok) return null as T;
    if (candidate && typeof candidate === "object" && !Array.isArray(candidate))
      parsed = candidate as Record<string, unknown>;
    else parseError = new SyntaxError("Unexpected non-object JSON payload");
  } catch (error) {
    parseError = error;
  }

  if (!parsed) {
    const statusCause =
      parseError ?? new Error(`Non-JSON response (HTTP ${response.status})`);
    if (response.status === 409) throw new PilotBusyError(statusCause);
    if (response.status === 429) throw new AgentFailure("quota", statusCause);
    if (response.status === 401 || response.status === 403)
      throw new AgentFailure("session", statusCause);
    if (response.status === 504) throw new AgentFailure("timeout", statusCause);
    if (response.status === 503)
      throw new AgentFailure("unavailable", statusCause);
    throw new AgentFailure("bad_gateway", statusCause);
  }

  if (response.ok) return parsed as T;
  if (response.status === 409) throw new PilotBusyError();
  if (response.status === 429) throw new AgentFailure("quota");
  if (response.status === 401 || response.status === 403)
    throw new AgentFailure("session");
  if (response.status === 504) throw new AgentFailure("timeout");
  const serverKind = typeof parsed.error === "string" ? parsed.error : "";
  const allowed: readonly AgentFailureKind[] = [
    "session",
    "quota",
    "busy",
    "timeout",
    "invalid",
    "unavailable",
    "bad_gateway",
  ];
  const kind: AgentFailureKind = allowed.includes(
    serverKind as AgentFailureKind,
  )
    ? (serverKind as AgentFailureKind)
    : response.status === 502
      ? "bad_gateway"
      : "unavailable";
  throw new AgentFailure(kind);
}
