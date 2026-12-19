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
import { trackAgentExecution } from "../storage/agent-usage.ts";
import { database } from "../storage/decks.ts";
import { learningTask } from "./learning-task.ts";
import { pilotCall, pilotEnabled, pilotServices } from "./pilot-service.ts";
import type { PilotAccount, PilotService } from "./pilot-types.ts";

export {
  PilotBusyError,
  pilotCall,
  pilotEnabled,
  pilotRequestAllowed,
} from "./pilot-service.ts";
export type {
  PilotAccount,
  PilotAttempt,
  PilotQuota,
  PilotService,
} from "./pilot-types.ts";

export async function getPilotAccount(
  owner: string,
  service: PilotService = "antigravity",
) {
  const {
    rows: [row],
  } = await database().query<PilotAccount>(
    "SELECT name, attached, verified, last_checked, reasoning_mode, primary_agent FROM vokai_agent_pilot WHERE provider=$2 AND owner_id=$1",
    [owner, service],
  );
  return row;
}

export async function claimPilot(
  owner: string,
  service: PilotService = "antigravity",
) {
  await database().query(
    "INSERT INTO vokai_agent_pilot (provider, owner_id, name) VALUES ($2, $1, $3) ON CONFLICT DO NOTHING",
    [owner, service, pilotServices[service].label],
  );
  return getPilotAccount(owner, service);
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
  await database().query(
    "UPDATE vokai_agent_pilot SET verified=$2, last_checked=now(), attached=attached OR ($2 AND $3) WHERE provider=$4 AND owner_id=$1",
    [owner, connected, attach, service],
  );
  return connected;
}

/** Makes one attached account the agent that prepares the owner's work. */
export async function choosePrimaryPilot(owner: string, service: PilotService) {
  await database().query(
    "UPDATE vokai_agent_pilot SET primary_agent = attached AND provider=$2 WHERE owner_id=$1",
    [owner, service],
  );
}

/** The primary connected account, otherwise Antigravity, otherwise Codex. */
export async function activePilotService(owner: string) {
  const { rows } = await database().query<{
    provider: PilotService;
    primary_agent: boolean;
  }>(
    "SELECT provider, primary_agent FROM vokai_agent_pilot WHERE owner_id=$1 AND attached AND verified",
    [owner],
  );
  const ready = rows.filter(
    (row) =>
      Object.hasOwn(pilotServices, row.provider) && pilotEnabled(row.provider),
  );
  return (
    ready.find((row) => row.primary_agent) ??
    ready.find((row) => row.provider === "antigravity") ??
    ready[0]
  )?.provider;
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

function accountProvider(
  owner: string,
  preference: PilotAccount["reasoning_mode"],
  service: PilotService,
  scope?: ExecutionScope,
): LanguageModelProvider {
  let model: string | undefined;
  let lastPrompt: PromptDescriptor | undefined;
  const provider: LanguageModelProvider = {
    id: service,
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
          const finish = await trackAgentExecution(
            owner,
            service,
            "isolated-profile",
            scope,
            taskId,
            retry,
            prompt,
          );
          return async (outcome, effectivePrompt, effectiveModel) => {
            try {
              await finish(outcome, effectiveModel, effectivePrompt ?? prompt);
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
      const account = await getPilotAccount(owner, service);
      if (!account?.attached || !account.verified)
        throw new AgentFailure("session");
      try {
        const response = await pilotCall<{
          data: unknown;
          model?: string;
          prompt?: unknown;
        }>(
          "/learn",
          "POST",
          {
            kind: taskId,
            promptVersion: expectedPrompt.version,
            templateHash: expectedPrompt.templateHash,
            data,
            outputSchema,
            preference,
            speculative:
              scope?.operation === "reader_prefetch" ||
              scope?.operation === "reader_chapter" ||
              scope?.operation === "reader_preparation",
          },
          signal,
          service,
        );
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
        if (error instanceof AgentFailure && error.kind === "session") {
          await database().query(
            "UPDATE vokai_agent_pilot SET verified=false, last_checked=now() WHERE provider=$2 AND owner_id=$1 AND attached",
            [owner, service],
          );
        }
        throw error;
      }
    },
  };
  authorizedProviders.add(provider);
  return provider;
}

export async function pilotLanguageModel(
  owner: string,
  scope?: ExecutionScope,
  preference?: PilotAccount["reasoning_mode"],
) {
  if (!pilotEnabled()) throw new AgentFailure("session");
  const service = await activePilotService(owner);
  const account = service && (await getPilotAccount(owner, service));
  if (service && account?.attached && account.verified)
    return accountProvider(
      owner,
      preference ?? account.reasoning_mode,
      service,
      scope,
    );
  throw new AgentFailure("session");
}
