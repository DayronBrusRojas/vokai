"use client";

import Image from "next/image";
import type { Ref } from "react";
import { X } from "lucide-react";
import { PROVIDER_LABELS, type AgentProvider } from "../policy.ts";
import type { AgentsView, ProfileOption } from "../types/connection.types.ts";
import { CodeLogin, DeviceLogin, OperatorLogin } from "./login-flows.tsx";
import type { Perform } from "./use-agents.ts";

export const PROVIDER_LOGOS: Record<AgentProvider, string> = {
  antigravity: "/agents/antigravity.svg",
  codex: "/agents/codex.png",
  claude: "/agents/claude.svg",
};

const VENDOR_NOTE: Record<AgentProvider, string> = {
  antigravity: "Google gestiona la autorización de tu cuenta.",
  codex: "OpenAI gestiona la autorización de tu cuenta de ChatGPT.",
  claude: "Anthropic gestiona la autorización de tu suscripción.",
};

export function AgentLogo({ provider }: { provider: AgentProvider }) {
  return (
    <span className="agent-logo">
      <Image
        src={PROVIDER_LOGOS[provider]}
        alt=""
        width={30}
        height={30}
        unoptimized
      />
    </span>
  );
}

interface DialogProps {
  ref: Ref<HTMLDialogElement>;
  view?: AgentsView;
  profileRef: string | null;
  open: boolean;
  saving: boolean;
  error: string;
  notice: string;
  perform: Perform;
  choose: (ref: string | null) => void;
  copy: (value: string, label: string) => void;
  notify: (message: string) => void;
  /** Close button and Escape: cancels a pending sign-in, then closes. */
  onClose: () => void;
  /** The native dialog finished closing. */
  onClosed: () => void;
}

/** Picks a provisioned profile, then follows that provider's sign-in. */
export function ConnectDialog({ ref, ...props }: DialogProps) {
  const known: ProfileOption[] = [
    ...(props.view?.available ?? []),
    ...(props.view?.connections ?? []).map((item) => ({
      ref: item.ref,
      provider: item.provider,
      label: item.name,
      loginKind: item.loginKind,
    })),
  ];
  const profile = known.find((item) => item.ref === props.profileRef);
  const connection = props.view?.connections.find(
    (item) => item.ref === props.profileRef,
  );
  const flow = profile && {
    profile,
    connection,
    open: props.open,
    saving: props.saving,
    perform: props.perform,
    copy: props.copy,
    notify: props.notify,
  };
  return (
    <dialog
      className="agent-dialog"
      ref={ref}
      aria-labelledby="agent-dialog-title"
      onClose={props.onClosed}
      onCancel={(event) => {
        event.preventDefault();
        props.onClose();
      }}
    >
      <div className="agent-section-head">
        <h2 id="agent-dialog-title">
          {profile
            ? `Conectar ${PROVIDER_LABELS[profile.provider]}`
            : "Agregar agente"}
        </h2>
        <button
          className="secondary compact"
          type="button"
          aria-label="Cerrar"
          disabled={props.saving}
          onClick={props.onClose}
        >
          <X size="1em" aria-hidden />
        </button>
      </div>
      {!profile && (
        <div className="agent-profile-list">
          {props.view?.available.length ? (
            props.view.available.map((item) => (
              <button
                key={item.ref}
                type="button"
                className="agent-profile"
                onClick={() => props.choose(item.ref)}
              >
                <AgentLogo provider={item.provider} />
                <span>
                  <strong>{item.label}</strong>
                  <small className="muted">Perfil {item.ref}</small>
                </span>
              </button>
            ))
          ) : (
            <p className="muted">No quedan perfiles libres en este servidor.</p>
          )}
        </div>
      )}
      {profile && <p className="muted">{VENDOR_NOTE[profile.provider]}</p>}
      {props.error && (
        <p className="alert" role="alert">
          {props.error}
        </p>
      )}
      {props.notice && (
        <p className="notice" role="status">
          {props.notice}
        </p>
      )}
      {flow && flow.profile.loginKind === "code" && <CodeLogin {...flow} />}
      {flow && flow.profile.loginKind === "device" && <DeviceLogin {...flow} />}
      {flow && flow.profile.loginKind === "operator" && (
        <OperatorLogin {...flow} />
      )}
    </dialog>
  );
}
