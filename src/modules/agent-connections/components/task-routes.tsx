"use client";

import {
  SelectMenu,
  type SelectMenuOption,
} from "../../../../app/components/ui/select-menu";
import { AGENT_TASKS, TASK_LABELS, type ReasoningMode } from "../policy.ts";
import type { AgentsView } from "../types/connection.types.ts";
import { MODE_OPTIONS } from "./connection-card.tsx";
import type { Perform } from "./use-agents.ts";

const AUTO = "auto";

/** Optional connection and mode per task family; «Automático» clears it. */
export function TaskRoutes({
  view,
  saving,
  perform,
}: {
  view: AgentsView;
  saving: boolean;
  perform: Perform;
}) {
  const attached = view.connections.filter((item) => item.attached);
  if (!attached.length) return null;
  const connections: SelectMenuOption<string>[] = [
    { value: AUTO, label: "Automático" },
    ...attached.map((item) => ({ value: item.ref, label: item.name })),
  ];
  const modes: SelectMenuOption<ReasoningMode | typeof AUTO>[] = [
    { value: AUTO, label: "Modo de la conexión" },
    ...MODE_OPTIONS,
  ];
  return (
    <section className="agent-routes" aria-labelledby="agent-routes-title">
      <h3 id="agent-routes-title">Por tarea</h3>
      {AGENT_TASKS.map((task) => {
        const route = view.routes.find((item) => item.task === task);
        const selected = attached.find(
          (item) => item.id === route?.connectionId,
        );
        const save = (connection: string, mode: string) =>
          void perform(
            "route",
            {
              task,
              connection: connection === AUTO ? null : connection,
              mode: connection === AUTO || mode === AUTO ? null : mode,
            },
            "Preferencia por tarea guardada.",
          );
        return (
          <div className="agent-route" key={task}>
            <strong>{TASK_LABELS[task]}</strong>
            <SelectMenu
              label="Conexión"
              value={selected?.ref ?? AUTO}
              disabled={saving}
              options={connections}
              onChange={(value) => save(value, route?.mode ?? AUTO)}
            />
            <SelectMenu
              label="Razonamiento"
              value={route?.mode ?? AUTO}
              disabled={saving || !selected}
              options={modes}
              onChange={(value) => save(selected?.ref ?? AUTO, value)}
            />
          </div>
        );
      })}
    </section>
  );
}
