"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  PilotAccount,
  PilotAttempt,
  PilotQuota,
} from "../../../src/agents/pilot";
import type { DeckSummary } from "../../../src/domain/decks";
import { AgentUsageHistory } from "./generation-usage";
import { CodexAccountCard } from "./codex-account";
import { CodexDialog, type CodexView } from "./codex-connection";
import { SelectMenu, type SelectMenuOption } from "../ui/select-menu";
import { formatDateTime } from "../ui/format-date";

const REASONING_MODES: SelectMenuOption<PilotAccount["reasoning_mode"]>[] = [
  { value: "fast", label: "Rápido" },
  { value: "balanced", label: "Equilibrado" },
  { value: "advanced", label: "Avanzado" },
];

const catalog = [
  {
    id: "antigravity",
    logo: "antigravity.svg",
    name: "Antigravity",
    description: "Vocabulario contextual con el agente oficial de Google.",
  },
  {
    id: "codex",
    logo: "codex.png",
    name: "OpenAI Codex",
    description: "Vocabulario contextual con tu plan de ChatGPT.",
  },
  {
    id: "claude",
    logo: "claude.svg",
    name: "Claude Code",
    description: "Agente de Anthropic. Integración pendiente.",
  },
  {
    id: "opencode",
    logo: "opencode.svg",
    name: "OpenCode",
    description:
      "Agente abierto con varios proveedores. Integración pendiente.",
  },
] as const;

type PilotView = {
  enabled?: boolean;
  account?: PilotAccount;
  attempt?: PilotAttempt | null;
  busy?: boolean;
  error?: string;
  quota?: PilotQuota;
  codex?: CodexView;
  active?: "antigravity" | "codex" | null;
};

export function AgentManager({ library }: { library: DeckSummary[] }) {
  const [view, setView] = useState<PilotView>();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selection, setSelection] = useState<
    "catalog" | "antigravity" | "codex"
  >("antigravity");
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [quota, setQuota] = useState<PilotQuota>();
  const dialog = useRef<HTMLDialogElement>(null);
  const account = view?.account;
  const attempt = view?.attempt;
  const attached = Boolean(account?.attached);
  const codex = view?.codex;
  const codexAttached = Boolean(codex?.account?.attached);

  const refresh = useCallback(async () => {
    const response = await fetch("/api/agents", { cache: "no-store" });
    if (!response.ok) throw new Error("No se pudo consultar tus agentes.");
    setView((await response.json()) as PilotView);
  }, []);

  useEffect(() => {
    let active = true;
    async function tick() {
      try {
        await refresh();
      } catch {
        if (active) setError("No se pudo consultar tus agentes.");
      }
    }
    void tick();
    const timer = window.setInterval(
      () => {
        void tick();
      },
      dialogOpen ? 900 : 5000,
    );
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [dialogOpen, refresh]);

  const perform = useCallback(
    async (action: string, data: object = {}, message = "") => {
      setSaving(true);
      setError("");
      setNotice("");
      try {
        const response = await fetch("/api/agents", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, ...data }),
        });
        const result = (await response.json()) as PilotView;
        if (!response.ok)
          throw new Error(result.error ?? "No se pudo actualizar la conexión.");
        const { active, ...state } = result;
        setView((previous) =>
          "provider" in data && data.provider === "codex"
            ? { ...previous, active, codex: { ...previous?.codex, ...state } }
            : { ...previous, ...result },
        );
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
    [],
  );

  const activatedAttempt = useRef<string | null>(null);
  useEffect(() => {
    if (
      !dialogOpen ||
      selection !== "antigravity" ||
      attached ||
      attempt?.phase !== "connected" ||
      activatedAttempt.current === attempt.id
    )
      return;
    const timer = window.setTimeout(() => {
      activatedAttempt.current = attempt.id;
      void perform(
        "attach",
        {},
        "Antigravity confirmó la conexión del perfil aislado.",
      );
    }, 0);
    return () => window.clearTimeout(timer);
  }, [attached, attempt?.id, attempt?.phase, dialogOpen, perform, selection]);

  function openConnection(agent: typeof selection = "antigravity") {
    setError("");
    setNotice("");
    setSelection(agent);
    dialog.current?.showModal();
    setDialogOpen(true);
  }

  const codexPerform = useCallback(
    (action: string, data: object = {}, message = "") =>
      perform(action, { ...data, provider: "codex" }, message),
    [perform],
  );

  async function closeConnection() {
    if (saving) return;
    const codexAttempt = codex?.attempt;
    if (
      selection === "codex" &&
      codexAttempt &&
      ["preparing", "waiting"].includes(codexAttempt.phase)
    )
      await codexPerform("cancel", { id: codexAttempt.id });
    if (
      selection === "antigravity" &&
      attempt &&
      ["preparing", "waiting", "verifying"].includes(attempt.phase)
    )
      await perform("cancel", { id: attempt.id });
    dialog.current?.close();
  }

  return (
    <section className="panel agent-manager" aria-labelledby="agent-title">
      <header className="agent-section-head">
        <div>
          <h2 id="agent-title">Tus agentes</h2>
          <p className="muted">
            Conecta cuentas y elige quién prepara tus mazos.
          </p>
        </div>
        {view && (
          <button
            type="button"
            className="primary"
            onClick={() => openConnection("catalog")}
          >
            Agregar agente
          </button>
        )}
      </header>

      <div className="agent-catalog">
        {catalog.map((agent) => {
          const isPilot = agent.id === "antigravity";
          const isCodex = agent.id === "codex";
          const state = isPilot ? view : isCodex ? codex : undefined;
          const connected = isPilot ? attached : isCodex && codexAttached;
          return (
            <article className="agent-card" key={agent.id}>
              <div className="agent-section-head">
                <span className="agent-logo">
                  <Image
                    src={`/agents/${agent.logo}`}
                    alt=""
                    width={30}
                    height={30}
                    unoptimized
                  />
                </span>
                <span
                  className={`pill ${state?.enabled ? "pill-verified" : ""}`}
                >
                  {isPilot || isCodex
                    ? state?.enabled
                      ? "Disponible"
                      : "Piloto privado"
                    : "Próximamente"}
                </span>
              </div>
              <div>
                <h3>{agent.name}</h3>
                <p className="muted">{agent.description}</p>
              </div>
              <div className="agent-section-head agent-card-foot">
                <small className="muted">
                  {connected ? "1 cuenta conectada" : "0 cuentas conectadas"}
                </small>
                <button
                  type="button"
                  className="secondary"
                  disabled={!state?.enabled || connected}
                  aria-label={`Agregar cuenta de ${agent.name}`}
                  onClick={() =>
                    openConnection(isCodex ? "codex" : "antigravity")
                  }
                >
                  {connected ? "Conectada" : "Agregar cuenta"}
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {attached && account && (
        <div className="agent-account">
          <div className="agent-section-head">
            <div>
              <h3>{account.name}</h3>
              <p className="muted">Google Antigravity · Perfil aislado</p>
            </div>
            <span className={`pill ${account.verified ? "pill-verified" : ""}`}>
              {view?.busy
                ? "En actividad"
                : account.verified
                  ? "Conectada"
                  : "Sesión por verificar"}
            </span>
          </div>
          <div className="agent-account-details">
            <span>Vocabulario, ejemplos y traducciones</span>
            {account.last_checked && (
              <span>
                Última comprobación:{" "}
                {new Intl.DateTimeFormat("es", {
                  dateStyle: "medium",
                  timeStyle: "short",
                }).format(new Date(account.last_checked))}
              </span>
            )}
          </div>
          {codexAttached && view?.active !== "antigravity" && (
            <div className="action-bar">
              <button
                className="secondary"
                disabled={saving || !account.verified}
                onClick={() =>
                  void perform(
                    "primary",
                    {},
                    "Antigravity prepara ahora tu trabajo.",
                  )
                }
              >
                Usar como agente principal
              </button>
            </div>
          )}
          <details className="agent-menu">
            <summary>Administrar cuenta</summary>
            <form
              className="agent-name-form"
              onSubmit={(event) => {
                event.preventDefault();
                void perform(
                  "rename",
                  { name: new FormData(event.currentTarget).get("name") },
                  "Nombre guardado.",
                );
              }}
            >
              <label>
                Nombre de la conexión
                <input
                  name="name"
                  key={account.name}
                  defaultValue={account.name}
                  required
                  maxLength={60}
                />
              </label>
              <button className="secondary" disabled={saving}>
                Guardar
              </button>
            </form>
            <div className="action-bar">
              <button
                className="secondary"
                disabled={saving || view?.busy}
                onClick={() =>
                  void perform("check", {}, "Comprobación terminada.")
                }
              >
                Comprobar conexión
              </button>
              <button
                className="secondary"
                disabled={saving || view?.busy}
                onClick={() => openConnection()}
              >
                Reconectar
              </button>
              <button
                className="ghost-danger"
                disabled={saving}
                onClick={() =>
                  void perform("disconnect", {}, "Conexión retirada de Vokai.")
                }
              >
                Desconectar de Vokai
              </button>
            </div>
          </details>
          <div className="agent-preferences">
            <SelectMenu
              label="Modo de razonamiento"
              value={account.reasoning_mode ?? "fast"}
              disabled={saving}
              options={REASONING_MODES}
              onChange={(mode) => void perform("preference", { mode })}
            />
          </div>
          <details className="generation-usage">
            <summary>Uso restante</summary>
            <div className="agent-section-head">
              <p className="muted">
                {quota?.checkedAt
                  ? `Última sincronización · ${formatDateTime(quota.checkedAt)}`
                  : "Consulta la cuota informada por Google."}
              </p>
              <button
                className="secondary compact"
                type="button"
                disabled={saving || !account.verified}
                onClick={async () => {
                  const result = await perform("quota");
                  if (result?.quota) setQuota(result.quota);
                }}
              >
                Actualizar
              </button>
            </div>
            {quota?.groups.length ? (
              quota.groups.map((group) => (
                <details key={group.name} open>
                  <summary>{group.name}</summary>
                  <dl className="learning-metrics">
                    {group.buckets.map((bucket) => {
                      const remaining =
                        bucket.remaining === null
                          ? null
                          : Math.floor(bucket.remaining * 100);
                      return (
                        <div key={bucket.window} className="quota-bucket">
                          <dt>
                            {{
                              "5h": "Ventana de 5 horas",
                              weekly: "Semanal",
                              monthly: "Mensual",
                            }[bucket.window] ?? bucket.window}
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
                          {bucket.resetsAt && (
                            <small>
                              Se renueva {formatDateTime(bucket.resetsAt)}
                            </small>
                          )}
                        </div>
                      );
                    })}
                  </dl>
                </details>
              ))
            ) : (
              <p className="muted">Cuota disponible · No disponible</p>
            )}
          </details>
        </div>
      )}
      {codexAttached && codex?.account && (
        <CodexAccountCard
          codex={{ ...codex, account: codex.account }}
          primary={view?.active === "codex"}
          canChoose={attached}
          saving={saving}
          perform={codexPerform}
          onReconnect={() => openConnection("codex")}
        />
      )}
      {!dialogOpen && error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}
      {!dialogOpen && notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}

      <AgentUsageHistory library={library} />
      <dialog
        className="agent-dialog"
        ref={dialog}
        aria-labelledby="agent-dialog-title"
        onClose={() => setDialogOpen(false)}
        onCancel={(event) => {
          event.preventDefault();
          void closeConnection();
        }}
      >
        {selection === "catalog" ? (
          <>
            <div className="agent-section-head">
              <h2 id="agent-dialog-title">Agregar agente</h2>
              <button
                className="secondary"
                type="button"
                onClick={() => void closeConnection()}
              >
                Cerrar
              </button>
            </div>
            <div className="agent-dialog-actions">
              <button
                type="button"
                className="secondary"
                disabled={!view?.enabled || attached}
                onClick={() => setSelection("antigravity")}
              >
                Antigravity
              </button>
              <button
                type="button"
                className="secondary"
                disabled={!codex?.enabled || codexAttached}
                onClick={() => setSelection("codex")}
              >
                OpenAI Codex
              </button>
            </div>
          </>
        ) : selection === "codex" ? (
          <CodexDialog
            codex={codex}
            open={dialogOpen}
            saving={saving}
            error={error}
            notice={notice}
            perform={codexPerform}
            onClose={() => void closeConnection()}
            onCopy={async (code) => {
              try {
                await navigator.clipboard.writeText(code);
                setNotice("Código copiado.");
              } catch {
                setError("No se pudo copiar. Escribe el código en OpenAI.");
              }
            }}
          />
        ) : (
          <>
            <div className="agent-section-head">
              <span className="agent-logo">
                <Image
                  src="/agents/antigravity.svg"
                  width={32}
                  height={32}
                  alt=""
                  unoptimized
                />
              </span>
              <button
                className="secondary"
                type="button"
                disabled={saving}
                onClick={() => void closeConnection()}
              >
                Cerrar
              </button>
            </div>
            <h2 id="agent-dialog-title">Conectar Antigravity</h2>
            <p className="muted">
              Conecta el perfil aislado del piloto. Google gestiona la
              autorización de tu cuenta.
            </p>
            {error && (
              <p className="alert" role="alert">
                {error}
              </p>
            )}
            {notice && (
              <p className="notice" role="status">
                {notice}
              </p>
            )}
            {saving && <p role="status">Comprobando la conexión…</p>}
            {(attempt?.phase === "preparing" ||
              attempt?.phase === "verifying") && (
              <p role="status">
                {attempt.phase === "preparing"
                  ? "Preparando el enlace de Google…"
                  : "Google está verificando el código…"}
              </p>
            )}
            {attempt?.phase === "waiting" && attempt.url && (
              <form
                className="agent-auth-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  const code = new FormData(event.currentTarget).get("code");
                  event.currentTarget.reset();
                  void perform("confirm", { id: attempt.id, code });
                }}
              >
                <p>
                  Abre Google, revisa los permisos y vuelve con el código de un
                  solo uso.
                </p>
                <div className="action-bar">
                  <a
                    className="agent-google"
                    href={attempt.url}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    Abrir Google
                  </a>
                  <button
                    type="button"
                    className="secondary"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(attempt.url!);
                        setNotice("Enlace copiado.");
                      } catch {
                        setError(
                          "No se pudo copiar. Puedes abrir Google directamente.",
                        );
                      }
                    }}
                  >
                    Copiar enlace
                  </button>
                </div>
                <small className="muted">
                  Vence a las{" "}
                  {new Intl.DateTimeFormat("es", { timeStyle: "short" }).format(
                    attempt.expiresAt,
                  )}
                  .
                </small>
                <label>
                  Código de un solo uso
                  <input
                    type="password"
                    name="code"
                    required
                    minLength={8}
                    maxLength={512}
                    autoComplete="off"
                  />
                </label>
                <button className="primary" disabled={saving}>
                  Confirmar conexión
                </button>
              </form>
            )}
            {attempt?.phase === "connected" && !attached && (
              <button
                className="primary"
                disabled={saving}
                onClick={() =>
                  void perform("attach", {}, "Conexión confirmada.")
                }
              >
                Activar conexión en Vokai
              </button>
            )}
            {(!attempt ||
              ["failed", "expired", "cancelled"].includes(attempt.phase) ||
              (attempt.phase === "connected" && attached)) && (
              <div className="agent-dialog-actions">
                {attempt?.phase === "failed" && (
                  <p className="alert" role="alert">
                    Google o el piloto rechazaron la conexión. Puedes preparar
                    una solicitud nueva.
                  </p>
                )}
                {attempt?.phase === "expired" && (
                  <p className="alert" role="alert">
                    El enlace venció. Prepara otro para continuar.
                  </p>
                )}
                <button
                  className="primary"
                  disabled={saving || view?.busy}
                  onClick={async () => {
                    if (await perform("connect")) {
                      const next = await fetch("/api/agents", {
                        cache: "no-store",
                      });
                      if (
                        next.ok &&
                        ((await next.json()) as PilotView).account?.verified
                      )
                        setNotice(
                          "Antigravity confirmó la conexión del perfil aislado.",
                        );
                    }
                  }}
                >
                  {attempt?.phase === "failed" || attempt?.phase === "expired"
                    ? "Reintentar"
                    : "Conectar"}
                </button>
              </div>
            )}
          </>
        )}
      </dialog>
    </section>
  );
}
