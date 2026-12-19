"use client";

import type { PilotAccount } from "../../../src/agents/pilot";
import { SelectMenu, type SelectMenuOption } from "../ui/select-menu";
import type { CodexView, Perform } from "./codex-connection";

const REASONING_MODES: SelectMenuOption<PilotAccount["reasoning_mode"]>[] = [
  { value: "fast", label: "Rápido" },
  { value: "balanced", label: "Equilibrado" },
  { value: "advanced", label: "Avanzado" },
];

export function CodexAccountCard({
  codex,
  primary,
  canChoose,
  saving,
  perform,
  onReconnect,
}: {
  codex: CodexView & { account: PilotAccount };
  primary: boolean;
  canChoose: boolean;
  saving: boolean;
  perform: Perform;
  onReconnect: () => void;
}) {
  const { account } = codex;
  return (
    <div className="agent-account">
      <div className="agent-section-head">
        <div>
          <h3>{account.name}</h3>
          <p className="muted">OpenAI Codex · Perfil aislado</p>
        </div>
        <span className={`pill ${account.verified ? "pill-verified" : ""}`}>
          {codex.busy
            ? "En actividad"
            : account.verified
              ? "Conectada"
              : "Sesión por verificar"}
        </span>
      </div>
      <div className="agent-account-details">
        <span>
          {primary ? "Prepara tus mazos y lecturas" : "Cuenta en reserva"}
        </span>
        {account.last_checked && (
          <span>
            Última comprobación:{" "}
            {new Intl.DateTimeFormat("es", {
              dateStyle: "medium",
              timeStyle: "short",
            }).format(new Date(account.last_checked))}
          </span>
        )}
      </div>
      {canChoose && !primary && (
        <div className="action-bar">
          <button
            className="secondary"
            disabled={saving || !account.verified}
            onClick={() =>
              void perform("primary", {}, "Codex prepara ahora tu trabajo.")
            }
          >
            Usar como agente principal
          </button>
        </div>
      )}
      <details className="agent-menu">
        <summary>Administrar cuenta</summary>
        <form
          className="agent-name-form"
          onSubmit={(event) => {
            event.preventDefault();
            void perform(
              "rename",
              { name: new FormData(event.currentTarget).get("name") },
              "Nombre guardado.",
            );
          }}
        >
          <label>
            Nombre de la conexión
            <input
              name="name"
              key={account.name}
              defaultValue={account.name}
              required
              maxLength={60}
            />
          </label>
          <button className="secondary" disabled={saving}>
            Guardar
          </button>
        </form>
        <div className="action-bar">
          <button
            className="secondary"
            disabled={saving || codex.busy}
            onClick={() => void perform("check", {}, "Comprobación terminada.")}
          >
            Comprobar conexión
          </button>
          <button
            className="secondary"
            disabled={saving || codex.busy}
            onClick={onReconnect}
          >
            Reconectar
          </button>
          <button
            className="ghost-danger"
            disabled={saving}
            onClick={() =>
              void perform("disconnect", {}, "Conexión retirada de Vokai.")
            }
          >
            Desconectar de Vokai
          </button>
        </div>
      </details>
      <div className="agent-preferences">
        <SelectMenu
          label="Modo de razonamiento"
          value={account.reasoning_mode ?? "fast"}
          disabled={saving}
          options={REASONING_MODES}
          onChange={(mode) => void perform("preference", { mode })}
        />
      </div>
    </div>
  );
}
