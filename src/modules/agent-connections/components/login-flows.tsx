"use client";

import { useEffect, useRef } from "react";
import { ArrowUpRight, Copy, RefreshCw } from "lucide-react";
import type {
  ConnectionView,
  ProfileOption,
} from "../types/connection.types.ts";
import type { Perform } from "./use-agents.ts";

interface FlowProps {
  profile: ProfileOption;
  connection?: ConnectionView;
  open: boolean;
  saving: boolean;
  perform: Perform;
  copy: (value: string, label: string) => void;
  notify: (message: string) => void;
}

const time = (value: number) =>
  new Intl.DateTimeFormat("es-PE", {
    timeStyle: "short",
    timeZone: "America/Lima",
  }).format(value);

/** Activates the connection once the provider confirms the sign-in. */
function useAutoAttach({ profile, connection, open, perform }: FlowProps) {
  const done = useRef<string | null>(null);
  const attempt = connection?.attempt;
  useEffect(() => {
    if (
      !open ||
      connection?.attached ||
      attempt?.phase !== "connected" ||
      done.current === attempt.id
    )
      return;
    const timer = window.setTimeout(() => {
      done.current = attempt.id;
      void perform("attach", { ref: profile.ref }, "Conexión confirmada.");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [
    attempt?.id,
    attempt?.phase,
    connection?.attached,
    open,
    perform,
    profile.ref,
  ]);
}

function Retry({ profile, connection, saving, perform, notify }: FlowProps) {
  const phase = connection?.attempt?.phase;
  if (connection?.attached && connection.verified) return null;
  const idle =
    !connection?.attempt ||
    ["failed", "expired", "cancelled"].includes(phase ?? "") ||
    (phase === "connected" && connection.attached);
  if (!idle) return null;
  return (
    <div className="agent-dialog-actions">
      {phase === "failed" && (
        <p className="alert" role="alert">
          El proveedor no completó la autorización.
        </p>
      )}
      {phase === "expired" && (
        <p className="alert" role="alert">
          El código venció.
        </p>
      )}
      <button
        className="primary"
        disabled={saving || connection?.busy}
        onClick={async () => {
          const result = await perform("connect", { ref: profile.ref });
          // A new sign-in attempt is still pending; only a session counts.
          if (result && !result.attempt) notify("Conexión comprobada.");
        }}
      >
        {phase === "failed" || phase === "expired" ? "Reintentar" : "Conectar"}
      </button>
    </div>
  );
}

/** Antigravity: Google page plus a one-time code typed back into Vokai. */
export function CodeLogin(props: FlowProps) {
  useAutoAttach(props);
  const attempt = props.connection?.attempt;
  return (
    <>
      {attempt?.phase === "preparing" && (
        <p role="status">Preparando el enlace de Google…</p>
      )}
      {attempt?.phase === "verifying" && (
        <p role="status">Google está verificando el código…</p>
      )}
      {attempt?.phase === "waiting" && attempt.url && (
        <form
          className="agent-auth-form"
          onSubmit={(event) => {
            event.preventDefault();
            const code = new FormData(event.currentTarget).get("code");
            event.currentTarget.reset();
            void props.perform("confirm", {
              ref: props.profile.ref,
              id: attempt.id,
              code,
            });
          }}
        >
          <div className="action-bar">
            <a
              className="agent-google"
              href={attempt.url}
              rel="noopener noreferrer"
              target="_blank"
            >
              Abrir Google <ArrowUpRight size="1em" aria-hidden />
            </a>
            <button
              type="button"
              className="secondary"
              onClick={() => props.copy(attempt.url!, "Enlace copiado.")}
            >
              <Copy size="1em" aria-hidden /> Copiar enlace
            </button>
          </div>
          <small className="muted">Vence a las {time(attempt.expiresAt)}</small>
          <label>
            Código de un solo uso
            <input
              type="password"
              name="code"
              required
              minLength={8}
              maxLength={512}
              autoComplete="off"
            />
          </label>
          <button className="primary" disabled={props.saving}>
            Confirmar conexión
          </button>
        </form>
      )}
      <Retry {...props} />
    </>
  );
}

/** Codex: OpenAI device page and a code the person types there. */
export function DeviceLogin(props: FlowProps) {
  useAutoAttach(props);
  const attempt = props.connection?.attempt;
  return (
    <>
      {attempt?.phase === "preparing" && (
        <p role="status">Preparando el código de OpenAI…</p>
      )}
      {attempt?.phase === "waiting" && attempt.url && attempt.code && (
        <div className="agent-auth-form">
          <strong className="agent-device-code">{attempt.code}</strong>
          <div className="action-bar">
            <a
              className="agent-google"
              href={attempt.url}
              rel="noopener noreferrer"
              target="_blank"
            >
              Abrir OpenAI <ArrowUpRight size="1em" aria-hidden />
            </a>
            <button
              type="button"
              className="secondary"
              onClick={() => props.copy(attempt.code!, "Código copiado.")}
            >
              <Copy size="1em" aria-hidden /> Copiar código
            </button>
          </div>
          <small className="muted" role="status">
            Esperando a OpenAI. Vence a las {time(attempt.expiresAt)}
          </small>
        </div>
      )}
      <Retry {...props} />
    </>
  );
}

export const OPERATOR_LOGIN =
  "docker compose exec -it claude claude auth login";

/**
 * Claude Code: Anthropic does not allow third-party apps to offer Claude
 * sign-in, so the operator signs in on the server and Vokai only checks.
 */
export function OperatorLogin(props: FlowProps) {
  if (props.connection?.attached && props.connection.verified) return null;
  return (
    <div className="agent-auth-form">
      <p>Inicia sesión en el servidor con tu suscripción de Claude.</p>
      <code className="agent-command">{OPERATOR_LOGIN}</code>
      <div className="action-bar">
        <button
          type="button"
          className="secondary"
          onClick={() => props.copy(OPERATOR_LOGIN, "Comando copiado.")}
        >
          <Copy size="1em" aria-hidden /> Copiar comando
        </button>
        <button
          type="button"
          className="primary"
          disabled={props.saving || props.connection?.busy}
          onClick={() =>
            void props.perform(
              "connect",
              { ref: props.profile.ref },
              "Claude Code confirmó la sesión.",
            )
          }
        >
          <RefreshCw size="1em" aria-hidden /> Comprobar sesión
        </button>
      </div>
    </div>
  );
}
