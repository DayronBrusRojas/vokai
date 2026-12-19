import {
  preferenceChange,
  type PreferenceRow,
  type Patch,
  type Scope,
  type Change,
} from "../policy.ts";
import { rowSchema, snapshotSchema } from "../schemas/preferences.schema.ts";

function merge(rows: PreferenceRow[], next: PreferenceRow) {
  const current = rows.find((r) => r.scope === next.scope);
  if (current && current.revision >= next.revision) return rows;
  return [...rows.filter((r) => r.scope !== next.scope), next];
}
function preview(rows: PreferenceRow[], { scope, changes }: Change) {
  const settings = {
    ...rows.find((r) => r.scope === scope)?.settings,
    ...changes,
  };
  return [
    ...rows.filter((r) => r.scope !== scope),
    {
      scope,
      revision: 0,
      settings: Object.fromEntries(
        Object.entries(settings).filter(([, v]) => v !== null),
      ),
    },
  ];
}

export function createPreferenceStore(owner: string, initial: PreferenceRow[]) {
  let confirmed = initial;
  let error = "";
  const pending: Change[] = [];
  const listeners = new Set<() => void>();
  let state = { rows: initial, error, saving: false };
  let channel: BroadcastChannel | undefined;
  let tail = Promise.resolve();
  function emit() {
    state = {
      rows: pending.reduce(preview, confirmed),
      error,
      saving: pending.length > 0,
    };
    listeners.forEach((fn) => fn());
  }
  async function refresh() {
    try {
      const response = await fetch("/api/preferences", { cache: "no-store" });
      if (!response.ok) throw Error();
      const snapshot = snapshotSchema.parse(await response.json());
      if (snapshot.owner !== owner) throw Error();
      const next = snapshot.rows.reduce(merge, confirmed);
      if (next !== confirmed) {
        confirmed = next;
        emit();
      }
    } catch {
      error = "No se pudieron sincronizar las preferencias. Recarga la página.";
      emit();
    }
  }
  async function persist(change: Change) {
    try {
      const response = await fetch("/api/preferences", {
        method: "PATCH",
        keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(change),
      });
      if (!response.ok) {
        await refresh();
        error =
          response.status === 409
            ? "Ese ajuste cambió en otra ventana. Revisa el valor antes de repetir el cambio."
            : "No se pudo guardar el ajuste. Revisa tu sesión.";
        return;
      }
      confirmed = merge(confirmed, rowSchema.parse(await response.json()));
      channel?.postMessage("refresh");
    } catch {
      await refresh();
      error = "No se pudo confirmar el cambio de preferencias.";
    } finally {
      pending.shift();
      emit();
    }
  }
  return {
    owner,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    snapshot: () => state,
    update(scope: Scope, changes: Patch) {
      const change = preferenceChange(owner, state.rows, scope, changes);
      error = "";
      pending.push(change);
      emit();
      tail = tail.then(() => persist(change));
      return tail;
    },
    async flush() {
      await tail;
      if (error) throw new Error(error);
    },
    dismiss() {
      error = "";
      emit();
    },
    connect() {
      if (typeof BroadcastChannel !== "undefined") {
        try {
          channel = new BroadcastChannel("vokai-preferences:" + owner);
          channel.onmessage = refresh;
        } catch {
          // Restricted browser contexts can still refresh over HTTP.
        }
      }
      const check = () => {
        if (!document.hidden) void refresh();
      };
      window.addEventListener("focus", check);
      window.addEventListener("pageshow", check);
      document.addEventListener("visibilitychange", check);
      const timer = window.setInterval(check, 30000);
      void refresh();
      return () => {
        window.removeEventListener("focus", check);
        window.removeEventListener("pageshow", check);
        document.removeEventListener("visibilitychange", check);
        window.clearInterval(timer);
        channel?.close();
        channel = undefined;
      };
    },
  };
}
