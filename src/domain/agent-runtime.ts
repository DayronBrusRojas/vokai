export const agentFailureMessages = {
  quota:
    "El agente alcanzó su cuota. Espera a que se renueve y reanuda el mazo.",
  session:
    "Conecta o comprueba un agente en Ajustes → Tus agentes para continuar.",
  timeout:
    "El agente tardó demasiado. Puedes reanudar el mazo desde las tarjetas guardadas.",
  invalid:
    "El agente devolvió campos que no pasaron la validación. Puedes reanudar el mazo desde las tarjetas guardadas.",
  unavailable:
    "El agente no está disponible. Comprueba la conexión en Ajustes y reanuda el mazo.",
} as const;

export type AgentFailureKind = keyof typeof agentFailureMessages;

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
  const message = error instanceof Error ? error.message : "";
  if (/cuota|saldo|quota|rate.?limit|HTTP 429/i.test(message)) return "quota";
  if (/clave|credencial|sesión|unauthori[sz]ed|HTTP 40[13]/i.test(message))
    return "session";
  if (error instanceof Error && error.name === "TimeoutError") return "timeout";
  if (
    error instanceof Error &&
    (error.name === "ZodError" ||
      error instanceof SyntaxError ||
      /salida|respuesta válida/i.test(message))
  )
    return "invalid";
  return "unavailable";
}
