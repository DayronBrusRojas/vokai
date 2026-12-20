"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, RefreshCw, Star, Unplug } from "lucide-react";
import { formatDateTime } from "../../../../app/components/ui/format-date";
import { LearningSwitch } from "../../../../app/components/ui/learning-controls";
import {
  SelectMenu,
  type SelectMenuOption,
} from "../../../../app/components/ui/select-menu";
import {
  PROVIDER_EFFORTS,
  PROVIDER_LABELS,
  type ReasoningMode,
} from "../policy.ts";
import type { ConnectionView } from "../types/connection.types.ts";
import { AgentLogo } from "./connect-dialog.tsx";
import { QuotaPanel } from "./quota-panel.tsx";
import type { Perform } from "./use-agents.ts";

export const MODE_OPTIONS: SelectMenuOption<ReasoningMode>[] = [
  { value: "fast", label: "Rápido" },
  { value: "balanced", label: "Equilibrado" },
  { value: "advanced", label: "Avanzado" },
];

function status(connection: ConnectionView) {
  if (!connection.serviceEnabled) return "Servicio deshabilitado";
  if (connection.serviceError) return "Servicio sin respuesta";
  if (!connection.enabled) return "Desactivada";
  if (connection.busy) return "En actividad";
  return connection.verified ? "Conectada" : "Sesión por verificar";
}

interface CardProps {
  connection: ConnectionView;
  first: boolean;
  last: boolean;
  saving: boolean;
  perform: Perform;
  move: (direction: -1 | 1) => void;
  reconnect: () => void;
}

/** Compact row with the essentials and a disclosure for management. */
export function ConnectionCard({
  connection,
  first,
  last,
  saving,
  perform,
  move,
  reconnect,
}: CardProps) {
  const ref = { ref: connection.ref };
  const [models, setModels] = useState<string[]>();
  const ready =
    connection.verified && connection.enabled && connection.serviceEnabled;
  return (
    <article className="agent-account agent-connection">
      <div className="agent-connection-head">
        <AgentLogo provider={connection.provider} />
        <div className="agent-connection-title">
          <h3>{connection.name}</h3>
          <p className="muted">
            {PROVIDER_LABELS[connection.provider]} · Perfil {connection.ref}
          </p>
        </div>
        <span className={`pill ${ready ? "pill-verified" : ""}`}>
          {status(connection)}
        </span>
        <div className="agent-order" role="group" aria-label="Orden">
          <button
            type="button"
            className="secondary compact"
            aria-label={`Subir ${connection.name}`}
            disabled={saving || first}
            onClick={() => move(-1)}
          >
            <ArrowUp size="1em" aria-hidden />
          </button>
          <button
            type="button"
            className="secondary compact"
            aria-label={`Bajar ${connection.name}`}
            disabled={saving || last}
            onClick={() => move(1)}
          >
            <ArrowDown size="1em" aria-hidden />
          </button>
        </div>
      </div>
      <div className="agent-account-details">
        {connection.primary && (
          <span className="agent-primary">
            <Star size="1em" aria-hidden /> Principal
          </span>
        )}
        <span>
          Modo {MODE_OPTIONS.find((m) => m.value === connection.mode)?.label} ·
          esfuerzo solicitado{" "}
          {PROVIDER_EFFORTS[connection.provider][connection.mode]}
        </span>
        <span>Modelo {connection.model ?? "predeterminado de la cuenta"}</span>
        <span>
          Última comprobación ·{" "}
          {connection.lastChecked
            ? formatDateTime(connection.lastChecked)
            : "No disponible"}
        </span>
      </div>
      <details className="agent-menu">
        <summary>Administrar</summary>
        <form
          className="agent-name-form"
          onSubmit={(event) => {
            event.preventDefault();
            const name = new FormData(event.currentTarget).get("name");
            void perform("rename", { ...ref, name }, "Alias guardado.");
          }}
        >
          <label>
            Alias
            <input
              name="name"
              key={connection.name}
              defaultValue={connection.name}
              required
              maxLength={60}
            />
          </label>
          <button className="secondary" disabled={saving}>
            Guardar
          </button>
        </form>
        <div className="agent-preferences">
          <SelectMenu
            label="Razonamiento"
            value={connection.mode}
            disabled={saving}
            options={MODE_OPTIONS}
            onChange={(mode) => void perform("preference", { ...ref, mode })}
          />
          <button
            type="button"
            className="secondary"
            disabled={saving || connection.busy || !ready}
            onClick={async () => {
              setModels(undefined);
              const result = await perform("models", ref);
              setModels(result?.models);
            }}
          >
            {models ? "Actualizar modelos" : "Consultar modelos"}
          </button>
          {models?.length === 0 && (
            <span className="muted">Sin modelos expl?citos habilitados.</span>
          )}
          {(!!models?.length || connection.model) && (
            <SelectMenu
              label="Modelo"
              value={connection.model ?? "default"}
              disabled={saving}
              options={[
                { value: "default", label: "Predeterminado de la cuenta" },
                ...(connection.model && !models?.includes(connection.model)
                  ? [
                      {
                        value: connection.model,
                        label: connection.model + " (guardado)",
                      },
                    ]
                  : []),
                ...(models ?? []).map((id) => ({ value: id, label: id })),
              ]}
              onChange={(model) =>
                void perform("model", {
                  ...ref,
                  model: model === "default" ? null : model,
                })
              }
            />
          )}
          <LearningSwitch
            checked={connection.enabled}
            disabled={saving}
            onChange={(enabled) =>
              void perform(
                "enabled",
                { ...ref, enabled },
                enabled ? "Conexión activada." : "Conexión desactivada.",
              )
            }
          >
            Usar en Vokai
          </LearningSwitch>
        </div>
        <div className="action-bar">
          {!connection.primary && (
            <button
              className="secondary"
              disabled={saving || !ready}
              onClick={() =>
                void perform("primary", ref, "Conexión principal actualizada.")
              }
            >
              <Star size="1em" aria-hidden /> Usar como principal
            </button>
          )}
          <button
            className="secondary"
            disabled={saving || connection.busy}
            onClick={() =>
              void perform("check", ref, "Comprobación terminada.")
            }
          >
            <RefreshCw size="1em" aria-hidden /> Comprobar
          </button>
          <button
            className="secondary"
            disabled={saving || connection.busy}
            onClick={reconnect}
          >
            Reconectar
          </button>
          <button
            className="ghost-danger"
            disabled={saving}
            onClick={() =>
              void perform("disconnect", ref, "Conexión retirada de Vokai.")
            }
          >
            <Unplug size="1em" aria-hidden /> Desconectar de Vokai
          </button>
        </div>
      </details>
      <QuotaPanel connection={connection} saving={saving} perform={perform} />
    </article>
  );
}
