"use client";

import { useEffect, useState } from "react";
import {
  readContextEngine,
  saveContextEngine,
  type ContextEngine,
} from "../reader/lookup/context-engine";

type AgentAccount = {
  name?: string | null;
  attached?: boolean;
  verified?: boolean;
  reasoning_mode?: "fast" | "balanced" | "advanced";
};

type AgentStatus = {
  enabled?: boolean;
  account?: AgentAccount;
  codex?: { account?: AgentAccount };
  active?: "antigravity" | "codex" | null;
};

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
  const [engine, setEngine] = useState<ContextEngine>("auto");
  const [agent, setAgent] = useState<AgentStatus>();

  useEffect(() => {
    queueMicrotask(() => setEngine(readContextEngine()));
    const request = new AbortController();
    fetch("/api/agents", { signal: request.signal })
      .then((response) => (response.ok ? response.json() : {}))
      .then((status: AgentStatus) => setAgent(status))
      .catch(() => {});
    return () => request.abort();
  }, []);

  const usesCodex = agent?.active === "codex";
  const account = usesCodex ? agent?.codex?.account : agent?.account;
  const agentReady = Boolean(account?.attached && account.verified);
  const modeLabel = MODE_LABELS[account?.reasoning_mode ?? "fast"] ?? "rápido";
  const choose = (value: ContextEngine) => {
    setEngine(value);
    saveContextEngine(value);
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
        ? "Prioriza la cuenta conectada más rápida y respalda con la IA local de Vokai."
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
        ? `Agente conectado · ${account?.name || (usesCodex ? "OpenAI Codex" : "Antigravity")}`
        : "Agente conectado",
      detail: agentReady
        ? usesCodex
          ? `OpenAI Codex (ChatGPT · modo ${modeLabel}).`
          : `Antigravity (Gemini · modo ${modeLabel}). Otras cuentas autorizadas aparecerán aquí al vincularse.`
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
        <p>Motor para resolver significados y pasajes dentro de la oración.</p>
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
