import { analysisStages } from "../../../src/domain/document";
import type {
  ReaderLookupOutcome,
  ReadingLocation,
  ReadingTerm,
} from "../../../src/domain/reading";

export type ReadingApiError = Error & {
  status?: number;
  agentRequested?: boolean;
};

/** JSON request to the reading API; failures keep status and agent flags. */
export async function api<T>(
  path: string,
  body?: object | FormData,
  method = "POST",
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(path, {
    cache: "no-store",
    signal,
    ...(body
      ? {
          method,
          body: body instanceof FormData ? body : JSON.stringify(body),
          headers:
            body instanceof FormData
              ? undefined
              : { "Content-Type": "application/json" },
        }
      : {}),
  });
  if (response.status === 401) window.location.replace("/login");
  const data = await response.json();
  if (!response.ok) {
    throw Object.assign(
      new Error(data.error || "La lectura no está disponible."),
      {
        status: response.status,
        agentRequested: data.agentRequested === true,
      },
    );
  }
  return data;
}

export const messageOf = (error: unknown) => (error as Error).message;

export const locationKey = (location: ReadingLocation) =>
  `${location.chapter}:${location.paragraph}:${location.start}:${location.end}`;

export const termKey = (term: ReadingTerm) => locationKey(term);

export const wait = (ms: number) =>
  new Promise((resolve) => setTimeout(resolve, ms));

export const readingStages = {
  ...analysisStages,
  classifying: "Limpiando elementos ajenos",
  language: "Organizando párrafos",
  preview: "Preparando el lector",
};

/** Reports how a lookup ended and how long it took, without blocking it. */
export function startLookupMeasurement(endpoint: string) {
  const started = performance.now();
  const eventId = crypto.randomUUID();
  return (outcome: ReaderLookupOutcome, agentRequested: boolean) => {
    void fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        action: "lookup-metric",
        eventId,
        outcome,
        agentRequested,
        durationMs: Math.min(600_000, Math.round(performance.now() - started)),
      }),
    }).catch(() => {});
  };
}
