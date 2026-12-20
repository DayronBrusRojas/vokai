"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AgentsView, LoginAttempt } from "../types/connection.types.ts";

export interface ActionResult extends Partial<AgentsView> {
  attempt?: LoginAttempt;
  quota?: unknown;
  models?: string[];
  error?: string;
}

export type Perform = (
  action: string,
  data?: object,
  message?: string,
) => Promise<ActionResult | undefined>;

/**
 * Polls `/api/agents` and runs actions. Every response carries a sequence
 * number; an older poll that resolves after a newer one is discarded, so the
 * view never jumps back to a previous state.
 */
export function useAgents(fast: boolean) {
  const [view, setView] = useState<AgentsView>();
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const sequence = useRef(0);
  const applied = useRef(0);

  const apply = useCallback((ticket: number, next: AgentsView) => {
    if (ticket < applied.current) return;
    applied.current = ticket;
    setView(next);
  }, []);

  const refresh = useCallback(async () => {
    const ticket = ++sequence.current;
    const response = await fetch("/api/agents", { cache: "no-store" });
    if (!response.ok) throw new Error("No se pudo consultar tus agentes.");
    apply(ticket, (await response.json()) as AgentsView);
  }, [apply]);

  useEffect(() => {
    let active = true;
    const tick = () =>
      refresh().catch(() => {
        if (active) setError("No se pudo consultar tus agentes.");
      });
    void tick();
    const timer = window.setInterval(tick, fast ? 900 : 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [fast, refresh]);

  const perform: Perform = useCallback(
    async (action, data = {}, message = "") => {
      setSaving(true);
      setError("");
      setNotice("");
      const ticket = ++sequence.current;
      try {
        const response = await fetch("/api/agents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, ...data }),
        });
        const result = (await response.json()) as ActionResult;
        if (!response.ok)
          throw new Error(result.error ?? "No se pudo actualizar la conexión.");
        if (result.connections) apply(ticket, result as AgentsView);
        window.dispatchEvent(new Event("vokai:agents"));
        setNotice(message);
        return result;
      } catch (failure) {
        setError(
          failure instanceof Error
            ? failure.message
            : "No se pudo actualizar la conexión.",
        );
        return undefined;
      } finally {
        setSaving(false);
      }
    },
    [apply],
  );

  return { view, saving, notice, error, setNotice, setError, perform };
}
