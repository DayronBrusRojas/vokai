"use client";

import { useEffect, useState } from "react";
import type { ExecutionReport } from "../../src/domain/agent-usage";
import type { DeckSummary } from "../../src/domain/decks";

const number = new Intl.NumberFormat("es");
const value = (data?: number | null) =>
  data == null ? "No disponible" : number.format(data);
const time = (ms?: number) =>
  ms === undefined
    ? "No disponible"
    : `${number.format(Math.round(ms / 1000))} s`;
const title = (provider: string) =>
  ({ antigravity: "Antigravity", codex: "OpenAI Codex" })[provider] ?? provider;
const operations: Record<string, string> = {
  reading_import: "Importación de lectura",
  automatic_analysis: "Análisis para generación automática",
  reader_lookup: "Consulta contextual",
  reader_prefetch: "Traducción anticipada",
  reader_sentence: "Traducción solicitada",
  reader_preparation: "Preparación de vocabulario",
  reader_deck: "Mazo desde una lectura",
  automatic_deck: "Generación automática",
  native_image: "Ilustración del agente",
  legacy: "Actividad anterior",
};

function UsageRows({ rows }: { rows: ExecutionReport[] }) {
  return rows.map((row) => (
    <div
      className="usage-record"
      key={`${row.period ?? "deck"}/${row.provider}/${row.accountId}/${row.operation}`}
    >
      <h3>
        {title(row.provider)}
        {row.operation && operations[row.operation]
          ? ` · ${operations[row.operation]}`
          : ""}
        {row.period ? ` · ${row.period}` : ""}
      </h3>
      <p className="muted">
        {row.accountId === "isolated-profile"
          ? "Perfil aislado"
          : row.accountId}
      </p>
      <dl className="learning-metrics">
        <div>
          <dt>Ejecuciones</dt>
          <dd>{value(row.executions)}</dd>
        </div>
        <div>
          <dt>Reintentos</dt>
          <dd>{value(row.retries)}</dd>
        </div>
        <div>
          <dt>Errores</dt>
          <dd>{value(row.errors)}</dd>
        </div>
        <div>
          <dt>Interrupciones</dt>
          <dd>{value(row.interrupted)}</dd>
        </div>
        <div>
          <dt>Procesamiento del agente</dt>
          <dd>{time(row.durationMs)}</dd>
        </div>
        <div>
          <dt>Modelo efectivo</dt>
          <dd>{row.model ?? "No disponible"}</dd>
        </div>
        <div>
          <dt>Tokens de entrada</dt>
          <dd>{value(row.inputTokens)}</dd>
        </div>
        <div>
          <dt>Tokens de salida</dt>
          <dd>{value(row.outputTokens)}</dd>
        </div>
        <div>
          <dt>Tokens totales</dt>
          <dd>{value(row.totalTokens)}</dd>
        </div>
        {row.reasoningTokens !== null && (
          <div>
            <dt>Tokens de razonamiento</dt>
            <dd>{value(row.reasoningTokens)}</dd>
          </div>
        )}
        {row.cachedInputTokens !== null && (
          <div>
            <dt>Tokens de entrada en caché</dt>
            <dd>{value(row.cachedInputTokens)}</dd>
          </div>
        )}
      </dl>
      {row.tokenRecords > 0 && (
        <small className="muted">
          Cobertura de tokens · {row.tokenRecords} de {row.executions}{" "}
          ejecuciones ·{" "}
          {
            {
              provider: "Proveedor",
              estimated: "Estimación",
              mixed: "Origen mixto",
              unavailable: "No disponible",
            }[row.tokenSource]
          }
        </small>
      )}
    </div>
  ));
}

function useUsage(path: string) {
  const [result, setResult] = useState<{
    path: string;
    rows?: ExecutionReport[];
  }>({ path: "" });
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    fetch(path, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        setResult({ path, rows: await response.json() });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ path });
      });
    return () => controller.abort();
  }, [path]);
  return result.path === path ? result : undefined;
}

function UsageContent({ result }: { result: ReturnType<typeof useUsage> }) {
  if (!result) return <p role="status">Cargando ejecuciones…</p>;
  if (!result.rows)
    return (
      <p className="alert" role="alert">
        No se pudo consultar el registro.
      </p>
    );
  return result.rows.length ? (
    <UsageRows rows={result.rows} />
  ) : (
    <p className="muted">Sin datos históricos para esta selección.</p>
  );
}

export function DeckGenerationDetails({ deck }: { deck: DeckSummary }) {
  const [open, setOpen] = useState(false);
  const result = useUsage(
    open ? `/api/agent-usage?scope=deck&deck=${deck.id}` : "",
  );
  const metrics = deck.progress.metrics;
  const rows = result?.rows;
  const completeTotals =
    rows?.length &&
    rows.every(
      (row) => row.tokenRecords === row.executions && row.totalTokens !== null,
    );
  return (
    <details
      className="panel generation-usage"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>Detalles de generación</summary>
      {open && (
        <>
          {metrics && (
            <dl className="learning-metrics">
              {deck.createdAt && (
                <div>
                  <dt>Fecha</dt>
                  <dd>{new Date(deck.createdAt).toLocaleDateString("es")}</dd>
                </div>
              )}
              <div>
                <dt>Tarjetas completadas</dt>
                <dd>
                  {value(metrics.cardsCompleted)} de{" "}
                  {value(deck.cardsRequested)}
                </dd>
              </div>
              <div>
                <dt>Tiempo de procesamiento</dt>
                <dd>{time(metrics.totalMs)}</dd>
              </div>
              <div>
                <dt>Primera tarjeta</dt>
                <dd>{time(metrics.timeToFirstCardMs)}</dd>
              </div>
              <div>
                <dt>Primer audio</dt>
                <dd>{time(metrics.timeToFirstAudioMs)}</dd>
              </div>
              <div>
                <dt>Primera imagen válida</dt>
                <dd>{time(metrics.timeToFirstImageMs)}</dd>
              </div>
              {metrics.linguisticCompletedMs !== undefined && (
                <div>
                  <dt>Publicación lingüística</dt>
                  <dd>{time(metrics.linguisticCompletedMs)}</dd>
                </div>
              )}
              {Object.entries(metrics.milestonesMs ?? {}).map(
                ([count, elapsed]) => (
                  <div key={count}>
                    <dt>Publicación de {count} tarjetas</dt>
                    <dd>{time(elapsed)}</dd>
                  </div>
                ),
              )}
              <div>
                <dt>Significados y traducciones</dt>
                <dd>
                  {time(
                    (metrics.llmEnrichMs ?? 0) + (metrics.translationMs ?? 0),
                  )}
                </dd>
              </div>
              <div>
                <dt>Audio Kokoro</dt>
                <dd>
                  {value(metrics.audiosGenerated)} clips ·{" "}
                  {time(metrics.audioMs)}
                </dd>
              </div>
              {metrics.audioCached !== undefined && (
                <div>
                  <dt>Audios reutilizados</dt>
                  <dd>{value(metrics.audioCached)}</dd>
                </div>
              )}
              {Boolean(metrics.preparedEntriesReused) && (
                <div>
                  <dt>Preparadas durante la lectura</dt>
                  <dd>{value(metrics.preparedEntriesReused)}</dd>
                </div>
              )}
              <div>
                <dt>Imágenes encontradas</dt>
                <dd>
                  {value(metrics.visualMetrics?.imagesRetrieved)} ·{" "}
                  {time(metrics.visualMetrics?.searchMs)}
                </dd>
              </div>
              <div>
                <dt>Imágenes generadas</dt>
                <dd>
                  {value(metrics.visualMetrics?.imagesGenerated)} ·{" "}
                  {time(metrics.visualMetrics?.generateMs)}
                </dd>
              </div>
              {metrics.cardsCompleted > 0 && (
                <>
                  <div>
                    <dt>Tiempo por tarjeta</dt>
                    <dd>
                      {time(
                        metrics.totalMs === undefined
                          ? undefined
                          : metrics.totalMs / metrics.cardsCompleted,
                      )}
                    </dd>
                  </div>
                  <div>
                    <dt>Tokens por tarjeta</dt>
                    <dd>
                      {value(
                        completeTotals
                          ? Math.round(
                              rows.reduce(
                                (sum, row) => sum + (row.totalTokens ?? 0),
                                0,
                              ) / metrics.cardsCompleted,
                            )
                          : null,
                      )}
                    </dd>
                  </div>
                </>
              )}
            </dl>
          )}
          <UsageContent result={result} />
        </>
      )}
    </details>
  );
}

export function AgentUsageHistory({ library }: { library: DeckSummary[] }) {
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState("7");
  const [deck, setDeck] = useState("");
  const [provider, setProvider] = useState("");
  const path = `/api/agent-usage?days=${days}&offset=${new Date().getTimezoneOffset()}${deck ? `&deck=${deck}` : ""}`;
  const result = useUsage(open ? path : "");
  const rows = result?.rows?.filter(
    (row) => !provider || provider === row.provider,
  );
  const periods = new Map<string, number>();
  for (const row of rows ?? []) {
    if (row.period)
      periods.set(row.period, (periods.get(row.period) ?? 0) + row.executions);
  }
  const peak = Math.max(1, ...periods.values());
  return (
    <details
      className="generation-usage"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>Historial de consumo</summary>
      {open && (
        <>
          <div className="prefs-grid">
            <label>
              Período
              <select
                value={days}
                onChange={(event) => setDays(event.target.value)}
              >
                <option value="1">Hoy</option>
                <option value="7">Últimos 7 días</option>
                <option value="30">Últimos 30 días</option>
              </select>
            </label>
            <label>
              Agente
              <select
                value={provider}
                onChange={(event) => setProvider(event.target.value)}
              >
                <option value="">Todos</option>
                <option value="antigravity">Antigravity</option>
                <option value="codex">OpenAI Codex</option>
              </select>
            </label>
            <label>
              Mazo
              <select
                value={deck}
                onChange={(event) => setDeck(event.target.value)}
              >
                <option value="">Todos, incluidos análisis sin mazo</option>
                {library.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p className="muted">
            Actividad registrada en Vokai. La cuota de tu cuenta se consulta con
            el proveedor.
          </p>
          {periods.size > 0 && (
            <figure className="usage-chart">
              <figcaption>Ejecuciones por día</figcaption>
              {[...periods].map(([period, count]) => (
                <div key={period}>
                  <time dateTime={period}>{period}</time>
                  <meter
                    aria-label={`Ejecuciones del ${period}`}
                    min={0}
                    max={peak}
                    value={count}
                  />
                  <span>{count}</span>
                </div>
              ))}
            </figure>
          )}
          <UsageContent result={result && { ...result, rows }} />
        </>
      )}
    </details>
  );
}
