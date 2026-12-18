import type {
  DeckResult,
  GenerationRequest,
  ImageAsset,
  VisualDirection,
} from "./contracts.ts";
import type { ExecutionOutcome } from "./agent-usage.ts";

export type Capability =
  | "structuredOutput"
  | "textGeneration"
  | "vision"
  | "imageGeneration"
  | "speechGeneration"
  | "toolCalling"
  | "localExecution"
  | "imageSearch"
  | "contentExtraction"
  | "storage"
  | "workflow";

export interface Provider {
  readonly id: string;
  readonly capabilities: readonly Capability[];
  readonly requiresApiKey: boolean;
  readonly billingMode: "local" | "free-tier" | "existing-plan" | "metered";
}

export interface PromptDescriptor {
  readonly taskId: string;
  readonly version: string;
  readonly templateHash: string;
  readonly assembledHash?: string;
}

export interface LanguageModelProvider extends Provider {
  readonly combinedLearning?: boolean;
  /** Convenience getter for the most recently completed call (not concurrency-safe). */
  modelName?(): string | undefined;
  /** Convenience getter for the most recently completed call (not concurrency-safe). */
  lastPromptTrace?(): PromptDescriptor | undefined;
  trackAttempt?(
    outputSchema: Record<string, unknown>,
    retry: boolean,
    prompt?: PromptDescriptor,
  ): Promise<
    (
      outcome: ExecutionOutcome,
      prompt?: PromptDescriptor,
      model?: string,
    ) => Promise<void>
  >;
  generate(
    input: {
      instructions: string;
      data: unknown;
      outputSchema: Record<string, unknown>;
      prompt?: PromptDescriptor;
      /** Per-attempt trace sink used to isolate metadata across concurrent calls. */
      onTrace?: (meta: { model?: string; prompt?: PromptDescriptor }) => void;
    },
    signal: AbortSignal,
  ): Promise<unknown>;
}
export interface VisionProvider extends Provider {
  assess(
    asset: ImageAsset,
    direction: VisualDirection,
    signal: AbortSignal,
  ): Promise<{ relevant: boolean; reason: string }>;
}
export interface SpeechProvider extends Provider {
  render(
    input: {
      text: string;
      context?: string;
      ipa?: string;
      locale: "en-US" | "en-GB";
      voice: string;
      speed: number;
    },
    signal: AbortSignal,
  ): Promise<Uint8Array>;
}
export interface ImageSearchProvider extends Provider {
  search(query: string, signal: AbortSignal): Promise<ImageAsset[]>;
}
export interface ImageGenerationProvider extends Provider {
  generate(
    direction: VisualDirection,
    signal: AbortSignal,
  ): Promise<ImageAsset>;
}
export interface ContentExtractionProvider extends Provider {
  extract(
    source: GenerationRequest["source"],
    signal: AbortSignal,
  ): Promise<{ text: string; title?: string; canonicalUrl?: string }>;
}
export interface StorageProvider extends Provider {
  read(key: string): Promise<Uint8Array | undefined>;
  write(key: string, data: Uint8Array, contentType: string): Promise<void>;
}
export interface WorkflowExecutor extends Provider {
  execute(request: GenerationRequest, signal: AbortSignal): Promise<DeckResult>;
}

export function providerOrder<T extends Provider>(
  available: readonly T[],
  policy: {
    ids: readonly string[];
    capabilities: readonly Capability[];
    allowExistingPlan: boolean;
  },
): T[] {
  return policy.ids.flatMap((id) => {
    const provider = available.find((entry) => entry.id === id);
    if (!provider || provider.billingMode === "metered") return [];
    if (provider.billingMode === "existing-plan" && !policy.allowExistingPlan)
      return [];
    return policy.capabilities.every((capability) =>
      provider.capabilities.includes(capability),
    )
      ? [provider]
      : [];
  });
}
