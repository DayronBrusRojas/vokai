import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { AgentFailure, agentFailureKind } from "../domain/agent-runtime.ts";
import {
  providerOrder,
  type LanguageModelProvider,
} from "../domain/providers.ts";

export interface AgentExecutionPolicy {
  /** The orchestrator supplies these IDs after validating workspace authorization. */
  authorizedFallbackIds: readonly string[];
  alternatives: readonly LanguageModelProvider[];
  allowExistingPlan: boolean;
}

export async function runStructured<T extends z.ZodType>(
  primary: LanguageModelProvider,
  schema: T,
  instructions: string,
  data: unknown,
  signal: AbortSignal,
  policy?: AgentExecutionPolicy,
): Promise<z.infer<T>> {
  const candidates = providerOrder([primary, ...(policy?.alternatives ?? [])], {
    ids: [...new Set([primary.id, ...(policy?.authorizedFallbackIds ?? [])])],
    capabilities: ["structuredOutput"],
    allowExistingPlan: policy?.allowExistingPlan ?? false,
  });
  if (candidates[0] !== primary) throw new AgentFailure("session");
  const payload = {
    instructions,
    data,
    outputSchema: z.toJSONSchema(schema, { target: "draft-07" }),
  };
  for (const [index, provider] of candidates.entries()) {
    for (let attempt = 0; attempt < 2; attempt++) {
      signal.throwIfAborted();
      try {
        return schema.parse(
          await provider.generate(
            payload,
            AbortSignal.any([signal, AbortSignal.timeout(180_000)]),
          ),
        );
      } catch (error) {
        signal.throwIfAborted();
        const kind = agentFailureKind(error);
        const persistent = kind === "quota" || kind === "session";
        if (!attempt && !persistent) {
          await delay(250, undefined, { signal });
          continue;
        }
        if (kind === "invalid" || index === candidates.length - 1)
          throw new AgentFailure(kind, error);
        break;
      }
    }
  }
  throw new AgentFailure("unavailable");
}
