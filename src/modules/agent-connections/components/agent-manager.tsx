"use client";

import { useRef, useState, type ReactNode } from "react";
import { Plus } from "lucide-react";
import { PROVIDER_LABELS } from "../policy.ts";
import type { ActiveRoute } from "../types/connection.types.ts";
import { ConnectDialog } from "./connect-dialog.tsx";
import { ConnectionCard } from "./connection-card.tsx";
import { TaskRoutes } from "./task-routes.tsx";
import { useAgents } from "./use-agents.ts";

const REASONS: Record<string, string> = {
  task: "preferencia por tarea",
  primary: "conexión principal",
  order: "primera en el orden",
};

function RouteLine({
  label,
  route,
}: {
  label: string;
  route: ActiveRoute | null;
}) {
  return (
    <span>
      {label} ·{" "}
      {route
        ? `${route.name} (${route.name === PROVIDER_LABELS[route.provider] ? "" : `${PROVIDER_LABELS[route.provider]}, `}${REASONS[route.reason] ?? route.reason})`
        : "Sin conexión disponible"}
    </span>
  );
}

/** Settings centre for authorized agent connections. */
export function AgentManager({ children }: { children?: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [profileRef, setProfileRef] = useState<string | null>(null);
  const agents = useAgents(open);
  const { view, saving, perform } = agents;
  const attached = (view?.connections ?? [])
    .filter((item) => item.attached)
    .sort((a, b) => a.priority - b.priority);

  function show(ref: string | null) {
    agents.setError("");
    agents.setNotice("");
    setProfileRef(ref);
    dialog.current?.showModal();
    setOpen(true);
  }

  async function close() {
    if (saving) return;
    const attempt = view?.connections.find(
      (c) => c.ref === profileRef,
    )?.attempt;
    if (
      attempt &&
      ["preparing", "waiting", "verifying"].includes(attempt.phase)
    )
      await perform("cancel", { ref: profileRef, id: attempt.id });
    dialog.current?.close();
  }

  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      agents.setNotice(label);
    } catch {
      agents.setError("No se pudo copiar.");
    }
  }

  function move(index: number, direction: -1 | 1) {
    const refs = attached.map((item) => item.ref);
    const target = index + direction;
    [refs[index], refs[target]] = [refs[target], refs[index]];
    void perform("order", { refs }, "Orden guardado.");
  }

  return (
    <section className="panel agent-manager" aria-labelledby="agent-title">
      <header className="agent-section-head">
        <div>
          <h2 id="agent-title">Tus agentes</h2>
          {view && (
            <p className="muted agent-routing">
              <RouteLine label="Mazos" route={view.active} />
              <RouteLine label="Lector" route={view.reader} />
            </p>
          )}
        </div>
        {view?.enabled && (
          <button
            type="button"
            className="primary"
            disabled={!view.available.length}
            onClick={() => show(null)}
          >
            <Plus size="1em" aria-hidden /> Agregar agente
          </button>
        )}
      </header>
      {view && !view.enabled && (
        <p className="muted">
          Los agentes privados no están habilitados en este servidor.
        </p>
      )}
      {attached.map((connection, index) => (
        <ConnectionCard
          key={connection.ref}
          connection={connection}
          first={index === 0}
          last={index === attached.length - 1}
          saving={saving}
          perform={perform}
          move={(direction) => move(index, direction)}
          reconnect={() => show(connection.ref)}
        />
      ))}
      {view && <TaskRoutes view={view} saving={saving} perform={perform} />}
      {!open && agents.error && (
        <p role="alert" className="alert">
          {agents.error}
        </p>
      )}
      {!open && agents.notice && (
        <p role="status" className="notice">
          {agents.notice}
        </p>
      )}
      {children}
      <ConnectDialog
        ref={dialog}
        view={view}
        profileRef={profileRef}
        open={open}
        saving={saving}
        error={agents.error}
        notice={agents.notice}
        perform={perform}
        choose={setProfileRef}
        copy={copy}
        notify={agents.setNotice}
        onClose={() => void close()}
        onClosed={() => setOpen(false)}
      />
    </section>
  );
}
