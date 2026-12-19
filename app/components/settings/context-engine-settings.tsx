"use client";

import { useEffect, useState } from "react";
import { usePreferences } from "../../../src/modules/preferences";
import type { Settings } from "../../../src/modules/preferences/policy";
import { PROVIDER_LABELS } from "../../../src/modules/agent-connections/policy";
import type { AgentsView } from "../../../src/modules/agent-connections/types/connection.types";
type ContextEngine = Settings["engine"];

type AgentStatus = Partial<Pick<AgentsView, "enabled" | "reader">>;

const MODE_LABELS: Record<"fast" | "balanced" | "advanced", string> = {
  fast: "rápido",
  balanced: "equilibrado",
  advanced: "avanzado",
};

/**
 * Chooses who resolves the meaning of a word in its sentence (double tap in the
 * reader). Only engines that can actually answer are offered.
 */
export function ContextEngineSettings() {
  const {
    effective: { engine },
    update,
  } = usePreferences();
  const [agent, setAgent] = useState<AgentStatus>();

  useEffect(() => {
    let request: AbortController;
    function refresh() {
      request?.abort();
      request = new AbortController();
      const { signal } = request;
      fetch("/api/agents", { signal, cache: "no-store" })
        .then((response) => (response.ok ? response.json() : {}))
        .then((status: AgentStatus) => {
          if (!signal.aborted) setAgent(status);
        })
        .catch(() => {
          if (!signal.aborted) setAgent({});
        });
    }
    refresh();
    window.addEventListener("vokai:agents", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      request.abort();
      window.removeEventListener("vokai:agents", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);

  // The reader route already accounts for task preference, primary and order.
  const route = agent?.reader ?? null;
  const agentReady = Boolean(route);
  const modeLabel = MODE_LABELS[route?.mode ?? "fast"] ?? "rápido";
  const choose = (value: ContextEngine) => {
    void update({ engine: value });
  };
  const options: {
    id: ContextEngine;
    title: string;
    detail: string;
    disabled?: boolean;
  }[] = [
    {
      id: "auto",
      title: "Automático (recomendado)",
      detail: agentReady
        ? "Prioriza la conexión del lector y respalda con la IA local de Vokai."
        : "Usa la IA local de Vokai mientras no haya cuentas conectadas.",
    },
    {
      id: "local",
      title: "IA local de Vokai",
      detail: "Traductor neuronal en el servidor, sin consumo de cuota.",
    },
    {
      id: "agent",
      title: agentReady
        ? `Agente conectado · ${route!.name}`
        : "Agente conectado",
      detail: route
        ? `${PROVIDER_LABELS[route.provider]} · modo ${modeLabel}${route.model ? ` · ${route.model}` : ""}.`
        : "Disponible al vincular una cuenta en «Tus agentes».",
      disabled: !agentReady,
    },
  ];

  return (
    <section className="audio-studio" aria-labelledby="context-engine-title">
      <header className="audio-studio-title">
        <div>
          <p className="product-eyebrow">Lector</p>
          <h2 id="context-engine-title">Sentido en contexto</h2>
        </div>
        <p>Palabras y fragmentos dentro de una oración.</p>
      </header>
      <fieldset className="voice-list">
        <legend>Quién resuelve el sentido</legend>
        {options.map((option) => (
          <div
            className="voice-row"
            key={option.id}
            data-selected={engine === option.id || undefined}
          >
            <label aria-disabled={option.disabled || undefined}>
              <input
                type="radio"
                name="context-engine"
                checked={engine === option.id}
                disabled={option.disabled}
                onChange={() => choose(option.id)}
              />
              <span>
                <strong>{option.title}</strong>
                <small>{option.detail}</small>
              </span>
              <i className="voice-selected" aria-hidden="true" />
            </label>
          </div>
        ))}
      </fieldset>
    </section>
  );
}
