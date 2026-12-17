/** Who resolves the meaning of a word in its sentence (double tap in the reader). */
export type ContextEngine = "auto" | "agent" | "local";

const contextEngineKey = "vokai-context-engine";

export function readContextEngine(): ContextEngine {
  try {
    const value = localStorage.getItem(contextEngineKey);
    return value === "agent" || value === "local" ? value : "auto";
  } catch {
    return "auto";
  }
}

export function saveContextEngine(engine: ContextEngine) {
  try {
    localStorage.setItem(contextEngineKey, engine);
  } catch {
    // The choice still applies for this session.
  }
}
