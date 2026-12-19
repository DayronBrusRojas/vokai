import { execFileSync } from "node:child_process";
import { z } from "zod";

export const compareManifestSchema = z.object({
  id: z.string().min(1),
  split: z.literal("dev_only"),
  holdoutAccessed: z.literal(false),
  taskId: z.string().min(1),
  promptVersion: z.string().min(1),
  level: z.enum(["A2", "B1", "B2"]),
  batchSize: z.number().int().min(1).max(8),
  caseIds: z.array(z.string().min(1)).min(1),
  providers: z
    .array(
      z.object({
        id: z.enum(["antigravity", "codex", "claude"]),
        vendor: z.string(),
        harness: z.string(),
        preference: z.enum(["fast", "balanced", "advanced"]),
        model: z.string().optional(),
      }),
    )
    .min(1)
    .max(3),
  plannedRequests: z.number().int().positive(),
  maxRequests: z.number().int().positive().max(52),
});
export type CompareManifest = z.infer<typeof compareManifestSchema>;
export type CompareProvider = CompareManifest["providers"][number];

export interface PlannedAttempt {
  batch: number;
  provider: CompareProvider;
  caseIds: string[];
}

/**
 * Splits the ordered cases into batches and rotates provider order between
 * batches. Every arm receives identical batches; the planned total must fit
 * inside the approved ceiling before anything is dispatched.
 */
export function planComparison(
  manifest: CompareManifest,
  available: ReadonlySet<string>,
): PlannedAttempt[] {
  const arms = manifest.providers.filter((item) => available.has(item.id));
  const batches: string[][] = [];
  for (let i = 0; i < manifest.caseIds.length; i += manifest.batchSize)
    batches.push(manifest.caseIds.slice(i, i + manifest.batchSize));
  const plan: PlannedAttempt[] = [];
  batches.forEach((caseIds, index) => {
    const offset = arms.length ? index % arms.length : 0;
    const order = [...arms.slice(offset), ...arms.slice(0, offset)];
    for (const provider of order)
      plan.push({ batch: index + 1, provider, caseIds });
  });
  if (plan.length > manifest.maxRequests)
    throw new Error(
      `Plan needs ${plan.length} requests, above the approved ${manifest.maxRequests}.`,
    );
  return plan;
}

/** Commit and dirty flag of the checkout that ran the experiment. */
export function checkoutState(cwd = process.cwd()) {
  const git = (...args: string[]) => {
    try {
      return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
    } catch {
      return null;
    }
  };
  const commit = git("rev-parse", "HEAD");
  const status = git("status", "--porcelain");
  return { commit, dirty: status === null ? null : status.length > 0 };
}

/** Provider service URL from the environment, or `undefined` when absent. */
export function providerUrl(id: CompareProvider["id"]) {
  const value = process.env[`VOKAI_EVAL_${id.toUpperCase()}_URL`];
  if (!value) return undefined;
  const url = new URL(value);
  if (!/^https?:$/.test(url.protocol))
    throw new Error(`Unsupported URL for ${id}`);
  return url.origin;
}
