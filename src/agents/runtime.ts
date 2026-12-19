import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import {
  AgentFailure,
  agentFailureKind,
  agentFailurePolicy,
} from "../domain/agent-runtime.ts";
import {
  providerOrder,
  type LanguageModelProvider,
  type PromptDescriptor,
} from "../domain/providers.ts";

export interface AgentExecutionPolicy {
  /** The orchestrator supplies these IDs after validating workspace authorization. */
  authorizedFallbackIds: readonly string[];
  alternatives: readonly LanguageModelProvider[];
  allowExistingPlan: boolean;
  outputSchema?: Record<string, unknown>;
  maxAttempts?: number;
  prompt?: PromptDescriptor;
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
    outputSchema:
      policy?.outputSchema ?? z.toJSONSchema(schema, { target: "draft-07" }),
    ...(policy?.prompt ? { prompt: policy.prompt } : {}),
  };
  for (const [index, provider] of candidates.entries()) {
    const maxAttempts = policy?.maxAttempts ?? 2;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      signal.throwIfAborted();
      let reportedTrace = false;
      let attemptPrompt: PromptDescriptor | undefined;
      let attemptModel: string | undefined;
      const attemptPayload = {
        ...payload,
        onTrace(meta: { model?: string; prompt?: PromptDescriptor }) {
          reportedTrace = true;
          if (meta.prompt) attemptPrompt = meta.prompt;
          if (meta.model) attemptModel = meta.model;
        },
      };
      const track = await provider.trackAttempt?.(
        payload.outputSchema,
        index > 0 || attempt > 0,
        policy?.prompt,
      );
      let value: z.infer<T>;
      const attemptTimeout = AbortSignal.timeout(180_000);
      try {
        value = schema.parse(
          await provider.generate(
            attemptPayload,
            AbortSignal.any([signal, attemptTimeout]),
          ),
        );
      } catch (error) {
        const kind = attemptTimeout.aborted
          ? "timeout"
          : agentFailureKind(error);
        const policy = agentFailurePolicy(kind);
        const callerCancelled =
          signal.aborted && agentFailureKind(signal.reason) !== "timeout";
        await track?.(
          callerCancelled ? "interrupted" : kind,
          attemptPrompt,
          attemptModel,
        );
        if (signal.aborted) {
          if (agentFailureKind(signal.reason) === "timeout") {
            throw new AgentFailure("timeout", error);
          }
          throw new AgentFailure("cancelled", error);
        }
        if (attempt + 1 < maxAttempts && policy.retryable) {
          await delay(250 * 2 ** attempt, undefined, { signal });
          continue;
        }
        if (
          !policy.allowAuthorizedFallback ||
          index === candidates.length - 1
        ) {
          throw error instanceof AgentFailure
            ? error
            : new AgentFailure(kind, error);
        }
        break;
      }
      await track?.(
        "ok",
        reportedTrace ? attemptPrompt : provider.lastPromptTrace?.(),
        attemptModel,
      );
      return value;
    }
  }
  throw new AgentFailure("unavailable");
}
