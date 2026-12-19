export type PromptTaskId =
  | "readerSentences"
  | "readerChapter"
  | "readerFragment"
  | "readerLookup"
  | "combined"
  | "example"
  | "meaning"
  | "translation"
  | "exampleTranslation"
  | "document"
  | "vocabulary"
  | "meanings"
  | "translations";

export interface PromptTaskPolicy {
  readonly version: string;
  readonly schemaKey: string;
  readonly templateFiles: readonly string[];
  readonly systemLines: readonly string[];
}

export interface PromptTrace {
  readonly taskId: PromptTaskId | string;
  readonly version: string;
  readonly templateHash: string;
  readonly assembledHash?: string;
}

export const PROMPT_HEADER: readonly string[];
export const PROMPT_FOOTER: readonly string[];
export const PROMPT_TEMPLATE_NAMES: readonly string[];
export const PROMPT_TASKS: Readonly<Record<PromptTaskId, PromptTaskPolicy>>;

export function loadPromptTemplates(
  promptsDir?: string | URL,
  tasks?: Readonly<Record<string, PromptTaskPolicy>>,
  overrideTemplates?: Record<string, string>,
): Record<string, string>;

export function computeTemplateHash(
  taskId: string,
  task: PromptTaskPolicy,
  templates: Record<string, string>,
): string;

export function resolvePromptSpec(
  taskId: PromptTaskId | string,
  options?: {
    expectedVersion?: string;
    tasks?: Readonly<Record<string, PromptTaskPolicy>>;
    templates?: Record<string, string>;
    promptsDir?: string | URL;
  },
): { taskId: string; version: string; templateHash: string };

export function assembleAuthoritativePrompt(input: {
  taskId: string;
  requestedVersion?: string;
  requestedTemplateHash?: string;
  outputSchema?: { properties?: Record<string, unknown> };
  serializedInput: string;
  tasks?: Readonly<Record<string, PromptTaskPolicy>>;
  templates?: Record<string, string>;
  promptsDir?: string | URL;
}):
  | {
      ok: true;
      prompt: string;
      trace: {
        taskId: string;
        version: string;
        templateHash: string;
        assembledHash: string;
      };
    }
  | {
      ok: false;
      reason:
        | "unknown_task"
        | "version_mismatch"
        | "schema_mismatch"
        | "template_hash_mismatch";
      expectedVersion?: string;
    };
