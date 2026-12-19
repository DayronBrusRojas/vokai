export const agentFailureMessages = {
  quota:
    "El agente alcanzó su cuota. Espera a que se renueve y reanuda el mazo.",
  session:
    "La sesión del agente externo no está activa o no se pudo verificar. Reconéctalo en Ajustes → Tus agentes (tu sesión en Vokai sigue abierta).",
  busy: "El agente está procesando otra solicitud. Espera unos segundos y reanuda el mazo.",
  timeout:
    "El agente tardó demasiado. Puedes reanudar el mazo desde las tarjetas guardadas.",
  unavailable:
    "El agente no está disponible. Comprueba la conexión en Ajustes y reanuda el mazo.",
  network:
    "No se pudo establecer conexión de red con el agente. Comprueba la conexión y reanuda el mazo.",
  bad_gateway:
    "El servicio intermediario del agente devolvió una respuesta inválida. Reintenta en unos momentos.",
  invalid:
    "El agente devolvió campos que no pasaron la validación. Puedes reanudar el mazo desde las tarjetas guardadas.",
  insufficient_content:
    "El texto no tiene suficiente contenido útil para generar tarjetas. Prueba con un fragmento más largo.",
  storage_failure:
    "Se interrumpió la conexión con la biblioteca. Tus tarjetas guardadas siguen seguras; reanuda en unos segundos.",
  cancelled:
    "La operación se canceló antes de terminar. Las tarjetas guardadas siguen disponibles.",
} as const;

export type AgentFailureKind = keyof typeof agentFailureMessages;

export interface AgentFailurePolicy {
  readonly retryable: boolean;
  readonly pauseJob: boolean;
  readonly httpStatus: number;
  readonly allowAuthorizedFallback: boolean;
}

const failurePolicies: Record<AgentFailureKind, AgentFailurePolicy> = {
  quota: {
    retryable: false,
    pauseJob: true,
    httpStatus: 429,
    allowAuthorizedFallback: true,
  },
  session: {
    retryable: false,
    pauseJob: true,
    httpStatus: 503,
    allowAuthorizedFallback: true,
  },
  busy: {
    retryable: false,
    pauseJob: true,
    httpStatus: 409,
    allowAuthorizedFallback: true,
  },
  timeout: {
    retryable: true,
    pauseJob: false,
    httpStatus: 504,
    allowAuthorizedFallback: true,
  },
  unavailable: {
    retryable: true,
    pauseJob: false,
    httpStatus: 503,
    allowAuthorizedFallback: true,
  },
  network: {
    retryable: true,
    pauseJob: false,
    httpStatus: 502,
    allowAuthorizedFallback: true,
  },
  bad_gateway: {
    retryable: true,
    pauseJob: false,
    httpStatus: 502,
    allowAuthorizedFallback: true,
  },
  invalid: {
    retryable: true,
    pauseJob: false,
    httpStatus: 422,
    allowAuthorizedFallback: false,
  },
  insufficient_content: {
    retryable: false,
    pauseJob: false,
    httpStatus: 422,
    allowAuthorizedFallback: false,
  },
  storage_failure: {
    retryable: false,
    pauseJob: true,
    httpStatus: 503,
    allowAuthorizedFallback: false,
  },
  cancelled: {
    retryable: false,
    pauseJob: false,
    httpStatus: 499,
    allowAuthorizedFallback: false,
  },
};

export function agentFailurePolicy(kind: AgentFailureKind): AgentFailurePolicy {
  return failurePolicies[kind];
}

export function shouldPauseJob(kind: AgentFailureKind): boolean {
  return failurePolicies[kind].pauseJob;
}

export function agentFailureHttpStatus(kind: AgentFailureKind): number {
  return failurePolicies[kind].httpStatus;
}

export class AgentFailure extends Error {
  readonly kind: AgentFailureKind;

  constructor(kind: AgentFailureKind, cause?: unknown) {
    super(agentFailureMessages[kind], { cause });
    this.name = "AgentFailure";
    this.kind = kind;
  }
}

export function agentFailureKind(error: unknown): AgentFailureKind {
  if (error instanceof AgentFailure) return error.kind;
  if (error instanceof Error) {
    if (error.name === "TimeoutError") return "timeout";
    if (error.name === "AbortError") {
      const cause = (error as { cause?: unknown }).cause;
      if (cause && cause !== error) {
        const inner = agentFailureKind(cause);
        if (inner === "timeout" || inner === "storage_failure") return inner;
      }
      return "cancelled";
    }
  }
  const message = error instanceof Error ? error.message : "";
  if (/cuota|saldo|quota|rate.?limit|HTTP 429/i.test(message)) return "quota";
  if (/clave|credencial|sesión|unauthori[sz]ed|HTTP 40[13]/i.test(message))
    return "session";
  if (/\bbusy\b|procesando otra solicitud|ocupad|HTTP 409/i.test(message))
    return "busy";
  if (/HTTP 502|bad gateway/i.test(message)) return "bad_gateway";
  if (/HTTP 504|gateway timeout/i.test(message)) return "timeout";
  if (
    error instanceof TypeError &&
    /fetch failed|network|ECONN|ENOTFOUND|EAI_AGAIN/i.test(message)
  )
    return "network";
  if (
    error instanceof Error &&
    (error.name === "ZodError" ||
      error instanceof SyntaxError ||
      /salida|respuesta válida/i.test(message))
  )
    return "invalid";
  return "unavailable";
}
