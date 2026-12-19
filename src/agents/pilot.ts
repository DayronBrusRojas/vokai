import { AgentFailure } from "../domain/agent-runtime.ts";
import type {
  LanguageModelProvider,
  PromptDescriptor,
} from "../domain/providers.ts";
import {
  assembleAuthoritativePrompt,
  resolvePromptSpec,
} from "../../prompts/registry.mjs";
import type { ExecutionScope } from "../domain/agent-usage.ts";
import {
  trackAgentExecution,
  type ExecutionTelemetry,
} from "../storage/agent-usage.ts";
import {
  claimConnection,
  connectionByRef,
  invalidateSession,
  recordCheck,
  resolveRoute,
  setPrimary,
} from "../modules/agent-connections/server.ts";
import type { Route } from "../modules/agent-connections/policy.ts";
import { learningTask } from "./learning-task.ts";
import { pilotCall, pilotEnabled, pilotProfile } from "./pilot-service.ts";
import type { PilotAccount, PilotService } from "./pilot-types.ts";

export {
  PilotBusyError,
  pilotCall,
  pilotEnabled,
  pilotProfile,
  pilotProfiles,
  pilotRequestAllowed,
} from "./pilot-service.ts";
export type {
  PilotAccount,
  PilotAttempt,
  PilotProvider,
  PilotQuota,
  PilotService,
} from "./pilot-types.ts";

export async function getPilotAccount(
  owner: string,
  service: PilotService = "antigravity",
): Promise<PilotAccount | undefined> {
  return connectionByRef(owner, service);
}

export async function claimPilot(
  owner: string,
  service: PilotService = "antigravity",
) {
  const profile = pilotProfile(service);
  if (!profile) return undefined;
  return claimConnection(owner, profile.ref, profile.provider, profile.label);
}

export async function checkPilot(
  owner: string,
  attach: boolean,
  service: PilotService = "antigravity",
) {
  let connected = true;
  try {
    await pilotCall("/check", "POST", undefined, undefined, service);
  } catch (error) {
    if (!(error instanceof AgentFailure) || error.kind !== "session")
      throw error;
    connected = false;
  }
  await recordCheck(owner, service, connected, attach);
  return connected;
}

/** Makes one attached connection the agent that prepares the owner's work. */
export async function choosePrimaryPilot(owner: string, service: PilotService) {
  await setPrimary(owner, service);
}

/** Profile that new deck work would use now, or `undefined`. */
export async function activePilotService(owner: string) {
  try {
    return (await resolveRoute(owner)).ref;
  } catch {
    return undefined;
  }
}

const authorizedProviders = new WeakSet<LanguageModelProvider>();

export function isAuthorizedPilotProvider(provider: LanguageModelProvider) {
  return authorizedProviders.has(provider);
}

function isValidPromptTrace(
  value: unknown,
): value is PromptDescriptor & { assembledHash: string } {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.taskId === "string" &&
    typeof candidate.version === "string" &&
    typeof candidate.templateHash === "string" &&
    /^[a-f0-9]{64}$/.test(candidate.templateHash) &&
    typeof candidate.assembledHash === "string" &&
    /^[a-f0-9]{64}$/.test(candidate.assembledHash)
  );
}

interface LearnResponse {
  data: unknown;
  model?: string;
  effort?: string;
  prompt?: unknown;
  harness?: { version?: unknown };
  usage?: Record<string, unknown>;
}

/** Keeps only counters the service reported as non-negative integers. */
function reportedTelemetry(response: LearnResponse): ExecutionTelemetry {
  const count = (key: string) => {
    const value = response.usage?.[key];
    return Number.isInteger(value) && (value as number) >= 0
      ? (value as number)
      : null;
  };
  return {
    inputTokens: count("inputTokens"),
    outputTokens: count("outputTokens"),
    cachedInputTokens: count("cachedInputTokens"),
    totalTokens: count("totalTokens"),
    effort:
      typeof response.effort === "string" ? response.effort.slice(0, 20) : null,
    harnessVersion:
      typeof response.harness?.version === "string"
        ? response.harness.version.slice(0, 40)
        : null,
  };
}

function accountProvider(
  owner: string,
  route: Route,
  scope?: ExecutionScope,
): LanguageModelProvider {
  const service = route.ref;
  let model: string | undefined;
  let lastPrompt: PromptDescriptor | undefined;
  let telemetry: ExecutionTelemetry | undefined;
  const provider: LanguageModelProvider = {
    id: route.provider,
    capabilities: ["structuredOutput", "textGeneration"],
    requiresApiKey: false,
    billingMode: "existing-plan",
    combinedLearning: true,
    modelName: () => model,
    lastPromptTrace: () => lastPrompt,
    ...(scope && {
      async trackAttempt(schema, retry, prompt) {
        try {
          const taskId = prompt?.taskId ?? learningTask(schema);
          telemetry = undefined;
          const finish = await trackAgentExecution(
            owner,
            route.provider,
            route.connectionId ?? service,
            scope,
            taskId,
            retry,
            prompt,
            route,
          );
          return async (outcome, effectivePrompt, effectiveModel) => {
            try {
              await finish(
                outcome,
                effectiveModel,
                effectivePrompt ?? prompt,
                telemetry,
              );
            } catch {
              console.warn("No se pudo cerrar el registro de ejecución.");
            }
          };
        } catch {
          console.warn("No se pudo guardar el registro de ejecución.");
          return async () => {};
        }
      },
    }),
    async generate({ outputSchema, data, prompt, onTrace }, signal) {
      const taskId = prompt?.taskId ?? learningTask(outputSchema);
      let expectedPrompt: PromptDescriptor;
      try {
        expectedPrompt = prompt
          ? resolvePromptSpec(taskId, { expectedVersion: prompt.version })
          : resolvePromptSpec(taskId);
      } catch (error) {
        throw new AgentFailure("invalid", error);
      }
      if (prompt && prompt.templateHash !== expectedPrompt.templateHash) {
        throw new AgentFailure(
          "invalid",
          new Error(`Prompt template hash mismatch for ${taskId}`),
        );
      }
      const expectedAssembled = assembleAuthoritativePrompt({
        taskId: expectedPrompt.taskId,
        requestedVersion: expectedPrompt.version,
        requestedTemplateHash: expectedPrompt.templateHash,
        outputSchema: outputSchema as { properties?: Record<string, unknown> },
        serializedInput: "",
      });
      if (!expectedAssembled.ok) {
        throw new AgentFailure(
          "invalid",
          new Error(
            `Prompt assembly mismatch for ${taskId}: ${expectedAssembled.reason}`,
          ),
        );
      }
      // Authorization is checked again before every request.
      const account = await getPilotAccount(owner, service);
      if (!account?.attached || !account.verified || account.enabled === false)
        throw new AgentFailure("session");
      try {
        const response = await pilotCall<LearnResponse>(
          "/learn",
          "POST",
          {
            kind: taskId,
            promptVersion: expectedPrompt.version,
            templateHash: expectedPrompt.templateHash,
            data,
            outputSchema,
            preference: route.mode,
            ...(route.model ? { model: route.model } : {}),
            speculative:
              scope?.operation === "reader_prefetch" ||
              scope?.operation === "reader_chapter" ||
              scope?.operation === "reader_preparation",
          },
          signal,
          service,
        );
        telemetry = reportedTelemetry(response);
        const callModel =
          typeof response.model === "string"
            ? response.model.slice(0, 120)
            : undefined;
        if (callModel) {
          model = callModel;
          onTrace?.({ model: callModel });
        }
        if (
          !isValidPromptTrace(response.prompt) ||
          response.prompt.taskId !== expectedPrompt.taskId ||
          response.prompt.version !== expectedPrompt.version ||
          response.prompt.templateHash !== expectedPrompt.templateHash ||
          response.prompt.assembledHash !==
            expectedAssembled.trace.assembledHash
        ) {
          throw new AgentFailure(
            "invalid",
            new Error(`Prompt execution trace mismatch for ${taskId}`),
          );
        }
        const callPrompt: PromptDescriptor = {
          taskId: response.prompt.taskId,
          version: response.prompt.version,
          templateHash: response.prompt.templateHash,
          assembledHash: response.prompt.assembledHash,
        };
        lastPrompt = callPrompt;
        onTrace?.({ model: callModel, prompt: callPrompt });
        return response.data;
      } catch (error) {
        if (error instanceof AgentFailure && error.kind === "session")
          await invalidateSession(owner, service);
        throw error;
      }
    },
  };
  authorizedProviders.add(provider);
  return provider;
}

/**
 * Returns the authorized provider for one operation. Deck jobs resume on the
 * connection, mode and model pinned when they were first routed.
 */
export async function pilotLanguageModel(
  owner: string,
  scope?: ExecutionScope,
  preference?: PilotAccount["reasoning_mode"],
) {
  if (!pilotEnabled()) throw new AgentFailure("session");
  const route = await resolveRoute(owner, scope);
  return accountProvider(
    owner,
    preference ? { ...route, mode: preference } : route,
    scope,
  );
}
