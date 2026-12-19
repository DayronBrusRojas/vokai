"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { formatDateTime } from "../../../../app/components/ui/format-date";
import type { ConnectionView } from "../types/connection.types.ts";
import type { Perform } from "./use-agents.ts";

interface Quota {
  checkedAt?: string;
  groups: {
    name: string;
    buckets: {
      window: string;
      remaining: number | null;
      resetsAt: string | null;
    }[];
  }[];
}

const WINDOWS: Record<string, string> = {
  "5h": "Ventana de 5 horas",
  weekly: "Semanal",
  monthly: "Mensual",
};

/**
 * Shows only what the provider reported. A missing fraction or reset date
 * reads «No disponible»; zero is a real value and is shown as such.
 */
export function QuotaPanel({
  connection,
  saving,
  perform,
}: {
  connection: ConnectionView;
  saving: boolean;
  perform: Perform;
}) {
  const [quota, setQuota] = useState<Quota>();
  if (!connection.quotaSupported)
    return (
      <p className="muted agent-quota-line">
        Uso restante y renovación · No disponible
      </p>
    );
  return (
    <details className="generation-usage">
      <summary>Uso restante</summary>
      <div className="agent-section-head">
        <p className="muted">
          {quota?.checkedAt
            ? `Dato del proveedor · ${formatDateTime(quota.checkedAt)}`
            : "Sin consultar"}
        </p>
        <button
          className="secondary compact"
          type="button"
          disabled={saving || !connection.verified}
          onClick={async () => {
            const result = await perform("quota", { ref: connection.ref });
            if (result?.quota) setQuota(result.quota as Quota);
          }}
        >
          <RefreshCw size="1em" aria-hidden /> Actualizar
        </button>
      </div>
      {quota?.groups.length ? (
        quota.groups.map((group) => (
          <dl className="learning-metrics" key={group.name}>
            {group.buckets.map((bucket) => {
              const remaining =
                bucket.remaining === null
                  ? null
                  : Math.floor(bucket.remaining * 100);
              return (
                <div key={bucket.window} className="quota-bucket">
                  <dt>
                    {group.name} · {WINDOWS[bucket.window] ?? bucket.window}
                  </dt>
                  <dd>
                    {remaining === null
                      ? "No disponible"
                      : `${remaining} % restante`}
                  </dd>
                  {remaining !== null && (
                    <meter
                      min={0}
                      max={100}
                      low={20}
                      optimum={100}
                      value={remaining}
                      aria-label="Cuota restante"
                    />
                  )}
                  <small>
                    {bucket.resetsAt
                      ? `Se renueva ${formatDateTime(bucket.resetsAt)}`
                      : "Renovación · No disponible"}
                  </small>
                </div>
              );
            })}
          </dl>
        ))
      ) : quota ? (
        <p className="muted">No disponible</p>
      ) : null}
    </details>
  );
}
