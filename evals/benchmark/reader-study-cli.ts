import { access, appendFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { z } from "zod";
import { translationBatchSize } from "../../src/domain/reader-translation.ts";
import { loadLanguageCases } from "./language.ts";
import { checkoutState, providerUrl } from "../runners/live-compare.ts";
import {
  capturePilotLearnCall,
  checkPilotAvailability,
  checkPilotSession,
  createRequestBudget,
  GLOBAL_REQUEST_CEILING,
} from "../runners/live-pilot.ts";
const cases = await loadLanguageCases();
const arms = [
  ["codex", "gpt-6.3-astra"],
  ["antigravity", "gemini-helium"],
  ["antigravity", "gemini-4-hydrogen"],
  ["claude", "sonnet"],
] as const;
const study = "reader-2026-v1";
const root = resolve("evals/results/local");
const dir = resolve(root, study);
const state = checkoutState();
const schema = z.object({
  sentences: z
    .array(
      z.object({
        id: z.number().int().min(1).max(translationBatchSize),
        translation: z.string().trim().min(1).max(1200),
      }),
    )
    .max(translationBatchSize),
});
const pilotToken = process.env.VOKAI_AGENT_PILOT_TOKEN ?? "";
const batches = [cases.slice(0, 8), cases.slice(8)];
async function execute() {
  if (!state.commit || state.dirty !== false || pilotToken.length < 32)
    throw Error("Clean commit and authorized pilots required");
  const ledgerPath = resolve(root, "live-requests.budget.json");
  await access(ledgerPath);
  const parent = createRequestBudget(GLOBAL_REQUEST_CEILING, { ledgerPath });
  try {
    if (
      parent.pending().length ||
      parent.snapshot().consumed < 83 ||
      parent.snapshot().remaining < 8
    )
      throw Error("Wrong checkpoint");
    await mkdir(dir, { recursive: true });
    const budget = createRequestBudget(8, {
      parent,
      ledgerPath: resolve(dir, "budget.json"),
    });
    try {
      if (budget.snapshot().consumed) throw Error("Never replay spent slots");
      for (const [i, batch] of batches.entries()) {
        const data = {
          alignments: false,
          sentences: batch.map((c, j) => ({ id: j + 1, text: c.text })),
        };
        for (const [provider, model] of i ? [...arms].reverse() : arms) {
          const pilotUrl = providerUrl(provider);
          if (!pilotUrl) throw Error("Missing pilot");
          const config = {
            pilotUrl,
            pilotToken,
            model,
            preference: "fast" as const,
          };
          if (
            (await checkPilotAvailability(config)).busy !== false ||
            !(await checkPilotSession(config)).connected
          )
            throw Error("Unavailable pilot");
          const record = await capturePilotLearnCall({
            config,
            budget,
            provider,
            label: [study, i, model].join("-"),
            taskId: "readerSentences",
            expectedVersion: "v2",
            data,
            outputSchema: z.toJSONSchema(schema),
            validate: (raw) => schema.safeParse(raw).success,
          });
          await appendFile(
            resolve(dir, "attempts.jsonl"),
            JSON.stringify({
              ...state,
              ...record,
              caseIds: batch.map((c) => c.id),
              batch: i,
              inputHash: createHash("sha256")
                .update(JSON.stringify(data))
                .digest("hex"),
            }) + "\n",
            { mode: 0o600 },
          );
          console.log(
            parent.snapshot().consumed,
            model,
            record.latencyMs,
            record.errorKind,
          );
          if (
            !record.ok ||
            record.transmittedModel !== model ||
            record.transmittedEffort !== "low" ||
            (provider === "antigravity" && record.effectiveModelId !== model)
          )
            throw Error("Invalid response");
        }
      }
    } finally {
      budget.release();
    }
  } finally {
    parent.release();
  }
}
if (process.argv.includes("--execute")) await execute();
else console.log({ study, cases: cases.length, requests: 8 });
