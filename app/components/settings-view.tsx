"use client";

import { useCallback, useEffect, useState } from "react";
import type { ProviderId } from "../../src/storage/settings";
import { CheckIcon, RefreshIcon } from "./icons";

interface ProviderDescriptor {
  id: ProviderId;
  name: string;
  description: string;
  billingMode: "local" | "free-tier";
  requiresApiKey: boolean;
  keyConfigured: boolean;
  keyHint: string | null;
  selectedModel: string;
  models: string[];
  capabilities: string[];
  setupHint: string;
  setupUrl?: string;
  envVar?: string;
}

interface CatalogResponse {
  activeProvider: ProviderId;
  locked: boolean;
  providers: ProviderDescriptor[];
  status?: {
    providerId: ProviderId;
    model: string;
    connected: boolean;
    latencyMs: number;
    message: string;
  };
  openrouterFreeModels?: string[];
}

const CAPABILITY_LABELS: Record<string, string> = {
  structuredOutput: "JSON estructurado",
  textGeneration: "Generación de texto",
  vision: "Evaluación visual",
  localExecution: "Ejecución local",
};

export function SettingsView() {
  const [catalog, setCatalog] = useState<CatalogResponse>();
  const [selectedId, setSelectedId] = useState<ProviderId>("llama.cpp");
  const [modelInput, setModelInput] = useState("");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [statusMessage, setStatusMessage] = useState<{
    ok: boolean;
    text: string;
    latencyMs?: number;
  }>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const loadCatalog = useCallback(
    async (fetchOpenRouter = false) => {
      try {
        const response = await fetch(
          fetchOpenRouter ? "/api/provider?models=openrouter" : "/api/provider",
          { cache: "no-store" },
        );
        const data = (await response.json()) as CatalogResponse;
        setCatalog(data);
        setSelectedId((prev) => (fetchOpenRouter ? prev : data.activeProvider));
        const activeDesc = data.providers.find(
          (p) => p.id === (fetchOpenRouter ? selectedId : data.activeProvider),
        );
        if (activeDesc) {
          setModelInput(activeDesc.selectedModel);
        }
        if (data.status && !fetchOpenRouter) {
          setStatusMessage({
            ok: data.status.connected,
            text: data.status.message,
            latencyMs: data.status.latencyMs,
          });
        }
      } catch {
        setError("No se pudo cargar la configuración de proveedores.");
      }
    },
    [selectedId],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadCatalog(false);
    }, 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function pickProvider(provider: ProviderDescriptor) {
    setSelectedId(provider.id);
    setModelInput(provider.selectedModel);
    setApiKeyInput("");
    setError("");
    setStatusMessage(undefined);
  }

  async function submitAction(action: "save" | "test" | "clearKey") {
    setBusy(action);
    setError("");
    setStatusMessage(undefined);
    try {
      const response = await fetch("/api/provider", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          providerId: selectedId,
          model: modelInput.trim() || undefined,
          apiKey: apiKeyInput.trim() || undefined,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "No se pudo completar la acción.");
      }
      if (data.catalog) {
        setCatalog(data.catalog);
      }
      if (data.status) {
        setStatusMessage({
          ok: data.status.connected,
          text: data.status.message,
          latencyMs: data.status.latencyMs,
        });
      }
      if (action === "save") setApiKeyInput("");
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Error de conexión.",
      );
    } finally {
      setBusy("");
    }
  }

  const currentProvider = catalog?.providers.find((p) => p.id === selectedId);
  const availableModels =
    selectedId === "openrouter" && catalog?.openrouterFreeModels?.length
      ? catalog.openrouterFreeModels
      : (currentProvider?.models ?? []);

  return (
    <div className="settings-shell">
      <section className="heading">
        <p className="eyebrow">PROVEEDORES Y PRESUPUESTO USD 0</p>
        <h1>
          Ajustes de IA<span className="dot">.</span>
        </h1>
        <p className="lead">
          Elige un proveedor local o una API gratuita autorizada sin activar
          facturación.
        </p>
      </section>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      {catalog && (
        <div className="provider-grid">
          {catalog.providers.map((provider) => {
            const isSelected = provider.id === selectedId;
            const isActive = provider.id === catalog.activeProvider;
            return (
              <button
                key={provider.id}
                type="button"
                className={`provider-card ${isSelected ? "selected" : ""}`}
                onClick={() => pickProvider(provider)}
              >
                <div className="provider-card-head">
                  <strong>{provider.name}</strong>
                  {isActive && (
                    <span className="pill pill-verified">Activo</span>
                  )}
                </div>
                <p className="muted">{provider.description}</p>
                <div className="badge-row">
                  <span className="pill">
                    {provider.billingMode === "local"
                      ? "Local"
                      : "Cuota gratuita"}
                  </span>
                  {provider.requiresApiKey && (
                    <span className="pill">
                      {provider.keyConfigured
                        ? `Clave ${provider.keyHint}`
                        : "Falta clave"}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {currentProvider && (
        <section className="panel form settings-detail">
          <div className="subcard-head">
            <div>
              <h2>{currentProvider.name}</h2>
              <small className="muted">{currentProvider.setupHint}</small>
            </div>
            <div className="badge-row">
              {currentProvider.capabilities.map((cap) => (
                <span key={cap} className="pill">
                  {CAPABILITY_LABELS[cap] || cap}
                </span>
              ))}
            </div>
          </div>

          <div className="form-grid">
            <label>
              Modelo compatible
              <select
                value={
                  availableModels.includes(modelInput)
                    ? modelInput
                    : "__custom__"
                }
                onChange={(e) => {
                  if (e.target.value !== "__custom__") {
                    setModelInput(e.target.value);
                  }
                }}
              >
                {availableModels.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
                {!availableModels.includes(modelInput) && modelInput && (
                  <option value="__custom__">{modelInput}</option>
                )}
              </select>
            </label>

            <label>
              Identificador exacto del modelo
              <input
                className="mono"
                value={modelInput}
                onChange={(e) => setModelInput(e.target.value)}
                placeholder={currentProvider.selectedModel}
                maxLength={160}
              />
            </label>
          </div>

          {selectedId === "openrouter" && (
            <div className="action-bar">
              <button
                type="button"
                className="secondary icon-btn"
                onClick={() => void loadCatalog(true)}
              >
                <RefreshIcon />
                <span>Cargar catálogo :free en vivo</span>
              </button>
              <small className="muted">
                OpenRouter bloquea cualquier modelo cuyo costo no sea
                exactamente 0.
              </small>
            </div>
          )}

          {currentProvider.requiresApiKey && !catalog?.locked && (
            <div className="subcard form">
              <label>
                Clave API ({currentProvider.envVar}) — se guarda solo en el
                servidor local y nunca vuelve al navegador
                <input
                  type="password"
                  autoComplete="off"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder={
                    currentProvider.keyConfigured
                      ? `Clave configurada (${currentProvider.keyHint}). Escribe otra solo si deseas reemplazarla.`
                      : "Pega tu clave gratuita aquí…"
                  }
                  maxLength={300}
                />
              </label>
              {currentProvider.setupUrl && (
                <small>
                  Cómo obtenerla sin cargos: abre{" "}
                  <a
                    href={currentProvider.setupUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {currentProvider.setupUrl}
                  </a>
                  , genera una API key sin activar tarjeta ni facturación y
                  pégala aquí o en <code>.env.local</code> bajo{" "}
                  <code>{currentProvider.envVar}</code>.
                </small>
              )}
            </div>
          )}

          {statusMessage && (
            <div
              className={statusMessage.ok ? "notice" : "alert"}
              role="status"
            >
              {statusMessage.ok && <CheckIcon size={14} />}
              <span>
                {statusMessage.text}
                {typeof statusMessage.latencyMs === "number" &&
                statusMessage.latencyMs > 0
                  ? ` (${statusMessage.latencyMs} ms)`
                  : ""}
              </span>
            </div>
          )}

          <div className="action-bar">
            {!catalog?.locked && (
              <button
                type="button"
                className="primary"
                disabled={Boolean(busy)}
                onClick={() => void submitAction("save")}
              >
                {busy === "save"
                  ? "Activando…"
                  : "Activar proveedor y comprobar"}
              </button>
            )}
            <button
              type="button"
              className="secondary icon-btn"
              disabled={Boolean(busy)}
              onClick={() => void submitAction("test")}
            >
              <RefreshIcon />
              <span>
                {busy === "test" ? "Comprobando…" : "Probar conexión"}
              </span>
            </button>
            {currentProvider.requiresApiKey &&
              currentProvider.keyConfigured &&
              !catalog?.locked && (
                <button
                  type="button"
                  className="ghost-danger"
                  disabled={Boolean(busy)}
                  onClick={() => void submitAction("clearKey")}
                >
                  Quitar clave guardada
                </button>
              )}
          </div>
        </section>
      )}
    </div>
  );
}
