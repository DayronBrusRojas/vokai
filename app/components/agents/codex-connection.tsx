"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import { ArrowUpRight } from "lucide-react";
import type { PilotAccount, PilotAttempt } from "../../../src/agents/pilot";

export type CodexView = {
  enabled?: boolean;
  account?: PilotAccount;
  attempt?: PilotAttempt | null;
  busy?: boolean;
};

export type Perform = (
  action: string,
  data?: object,
  message?: string,
) => Promise<unknown>;

export function CodexDialog({
  codex,
  open,
  saving,
  error,
  notice,
  perform,
  onClose,
  onCopy,
}: {
  codex?: CodexView;
  open: boolean;
  saving: boolean;
  error: string;
  notice: string;
  perform: Perform;
  onClose: () => void;
  onCopy: (code: string) => void;
}) {
  const attempt = codex?.attempt;
  const attached = Boolean(codex?.account?.attached);
  const activated = useRef<string | null>(null);

  useEffect(() => {
    if (
      !open ||
      attached ||
      attempt?.phase !== "connected" ||
      activated.current === attempt.id
    )
      return;
    const timer = window.setTimeout(() => {
      activated.current = attempt.id;
      void perform("attach", {}, "OpenAI confirmó la conexión de Codex.");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [attached, attempt?.id, attempt?.phase, open, perform]);

  const idle =
    !attempt ||
    ["failed", "expired", "cancelled"].includes(attempt.phase) ||
    (attempt.phase === "connected" && attached);

  return (
    <>
      <div className="agent-section-head">
        <span className="agent-logo">
          <Image
            src="/agents/codex.png"
            width={32}
            height={32}
            alt=""
            unoptimized
          />
        </span>
        <button
          className="secondary"
          type="button"
          disabled={saving}
          onClick={onClose}
        >
          Cerrar
        </button>
      </div>
      <h2 id="agent-dialog-title">Conectar OpenAI Codex</h2>
      <p className="muted">
        Codex se ejecuta en el perfil aislado de tu servidor. OpenAI gestiona la
        autorización de tu cuenta de ChatGPT.
      </p>
      {!codex?.enabled && (
        <p className="alert" role="alert">
          OpenAI Codex no está habilitado en este servidor.
        </p>
      )}
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {attempt?.phase === "preparing" && (
        <p role="status">Preparando el código de OpenAI…</p>
      )}
      {attempt?.phase === "waiting" && attempt.url && attempt.code && (
        <div className="agent-auth-form">
          <p>
            Abre OpenAI, inicia sesión con tu cuenta de ChatGPT e introduce este
            código.
          </p>
          <strong className="agent-device-code">{attempt.code}</strong>
          <div className="action-bar">
            <a
              className="agent-google"
              href={attempt.url}
              rel="noopener noreferrer"
              target="_blank"
            >
              Abrir OpenAI{" "}
              <ArrowUpRight className="inline-icon" size="1em" aria-hidden />
            </a>
            <button
              type="button"
              className="secondary"
              onClick={() => onCopy(attempt.code!)}
            >
              Copiar código
            </button>
          </div>
          <small className="muted" role="status">
            Esperando la autorización de OpenAI. Vence a las{" "}
            {new Intl.DateTimeFormat("es", { timeStyle: "short" }).format(
              attempt.expiresAt,
            )}
            .
          </small>
        </div>
      )}
      {attempt?.phase === "connected" && !attached && (
        <button
          className="primary"
          disabled={saving}
          onClick={() => void perform("attach", {}, "Conexión confirmada.")}
        >
          Activar conexión en Vokai
        </button>
      )}
      {codex?.enabled && idle && (
        <div className="agent-dialog-actions">
          {attempt?.phase === "failed" && (
            <p className="alert" role="alert">
              OpenAI no completó la autorización. Si se repite, permite el
              inicio de sesión con código de dispositivo para Codex en la
              configuración de seguridad de ChatGPT.
            </p>
          )}
          {attempt?.phase === "expired" && (
            <p className="alert" role="alert">
              El código venció. Prepara otro para continuar.
            </p>
          )}
          <button
            className="primary"
            disabled={saving || codex.busy}
            onClick={() => void perform("connect")}
          >
            {attempt?.phase === "failed" || attempt?.phase === "expired"
              ? "Reintentar"
              : "Conectar"}
          </button>
        </div>
      )}
    </>
  );
}
