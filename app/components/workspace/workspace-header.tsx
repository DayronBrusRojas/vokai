"use client";

export type View =
  | "home"
  | "library"
  | "readings"
  | "add"
  | "create"
  | "empty"
  | "manual"
  | "deck"
  | "study"
  | "explore"
  | "stats"
  | "settings";

const navigation = [
  ["home", "Inicio"],
  ["library", "Mazos"],
  ["readings", "Lecturas"],
  ["add", "Añadir"],
  ["stats", "Estadísticas"],
  ["settings", "Ajustes"],
] as const;

function isActive(view: View, destination: View) {
  return (
    view === destination ||
    (destination === "library" && view === "deck") ||
    (destination === "add" &&
      (view === "create" || view === "empty" || view === "manual"))
  );
}

export function WorkspaceHeader({
  view,
  onHome,
  onNavigate,
}: {
  view: View;
  onHome: () => void;
  onNavigate: (destination: View) => void;
}) {
  return (
    <header className="header" hidden={view === "study"}>
      <div className="header-inner">
        <button type="button" className="logo" onClick={onHome}>
          <span className="logo-mark" aria-hidden="true">
            V
          </span>
          <span>
            vokai<span className="logo-dot">.</span>
          </span>
        </button>
        <nav aria-label="Principal">
          {navigation.map(([destination, label]) => {
            const active = isActive(view, destination);
            return (
              <button
                type="button"
                key={destination}
                className={active ? "nav-active" : ""}
                aria-current={active ? "page" : undefined}
                onClick={() => onNavigate(destination)}
              >
                {label}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
