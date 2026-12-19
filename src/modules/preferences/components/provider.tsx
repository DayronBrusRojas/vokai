"use client";

import {
  createContext,
  useContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { createPreferenceStore } from "../services/store";
import {
  resolvePreferences,
  type PreferenceRow,
  type Patch,
  type Scope,
} from "../policy";
const Context = createContext<ReturnType<typeof createPreferenceStore> | null>(
  null,
);

export function PreferenceProvider({
  owner,
  rows,
  children,
}: {
  owner: string;
  rows: PreferenceRow[];
  children: ReactNode;
}) {
  const [store] = useState(() => createPreferenceStore(owner, rows));
  useEffect(() => store.connect(), [store]);
  const { error, saving } = useSyncExternalStore(
    store.subscribe,
    store.snapshot,
    store.snapshot,
  );
  return (
    <Context.Provider value={store}>
      {error && (
        <div className="alert" role="alert">
          {error}{" "}
          <button type="button" onClick={store.dismiss}>
            Cerrar
          </button>
        </div>
      )}
      {saving && (
        <span role="status" className="visually-hidden">
          Guardando preferencias…
        </span>
      )}
      {children}
    </Context.Provider>
  );
}
export function usePreferences(scope: Scope = "global") {
  const store = useContext(Context);
  if (!store) throw Error("Falta el proveedor de preferencias");
  const state = useSyncExternalStore(
    store.subscribe,
    store.snapshot,
    store.snapshot,
  );
  const forScope = useCallback(
    (key: Scope) => resolvePreferences(store.snapshot().rows, key).effective,
    [store],
  );
  return useMemo(
    () => ({
      ...resolvePreferences(state.rows, scope),
      forScope,
      owner: store.owner,
      saving: state.saving,
      update: (changes: Patch) => store.update(scope, changes),
      flush: store.flush,
    }),
    [state, scope, store, forScope],
  );
}
