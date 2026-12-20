import { z } from "zod";
import { appendFile, access, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { checkoutState, providerUrl } from "../runners/live-compare.ts";
import {
  capturePilotLearnCall,
  checkPilotAvailability,
  checkPilotSession,
  createRequestBudget,
  GLOBAL_REQUEST_CEILING,
} from "../runners/live-pilot.ts";

// Original probe. Only the first sentence resolves the English pronoun.
const context = [
  "The only person still waiting on platform nine was Elena, the station manager.",
  ...Array.from(
    { length: 98 },
    (_, i) =>
      "At minute " +
      (i + 1) +
      " the station clock ticked above the " +
      ["blue", "green", "yellow"][i % 3] +
      " bench, and rain rattled against the glass.",
  ),
  "The last train was gone.",
];
const data = {
  context,
  paragraphs: [
    { id: 100, text: '"Alone again," the manager whispered.' },
    {
      id: 101,
      text: "The station finally fell asleep. Before dawn, the manager put off the inspection, hid the brass key under the third blue bench, and turned off the light.",
    },
    { id: 102, text: "'I must not spill the beans,' the manager thought." },
  ],
};
const schema = z.object({
  paragraphs: z
    .array(
      z.object({
        id: z.number().int().min(0),
        spanish: z.string().trim().min(1).max(12000),
      }),
    )
    .max(40),
});
const arms = [
  ["antigravity", "gemini-helium"],
  ["codex", "gpt-6.3-astra"],
  ["antigravity", "gemini-4-hydrogen"],
  ["claude", "sonnet"],
  ["claude", "opus"],
  ["claude", "haiku"],
  ["claude", "fable"],
] as const;
const study = "literary-2026-v1";
const root = resolve("evals/results/local");
const dir = resolve(root, study);
const state = checkoutState();
const pilotToken = process.env.VOKAI_AGENT_PILOT_TOKEN ?? "";
async function execute() {
  if (!state.commit || state.dirty !== false || pilotToken.length < 32)
    throw Error("Clean checkout and isolated sessions required");
  const ledgerPath = resolve(root, "live-requests.budget.json");
  await access(ledgerPath);
  const parent = createRequestBudget(GLOBAL_REQUEST_CEILING, { ledgerPath });
  try {
    if (parent.pending().length || parent.snapshot().consumed !== 107)
      throw Error("Wrong checkpoint");
    await mkdir(dir, { recursive: true });
    const budget = createRequestBudget(arms.length, {
      parent,
      ledgerPath: resolve(dir, "budget.json"),
    });
    try {
      if (budget.snapshot().consumed) throw Error("Spent slots");
      for (const [provider, model] of arms) {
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
        const r = await capturePilotLearnCall({
          config,
          budget,
          provider,
          label: study + "-" + model,
          taskId: "readerChapter",
          expectedVersion: "v2",
          data,
          outputSchema: z.toJSONSchema(schema),
          validate: (raw) => schema.safeParse(raw).success,
        });
        await appendFile(
          resolve(dir, "attempts.jsonl"),
          JSON.stringify({
            ...state,
            ...r,
            inputHash: createHash("sha256")
              .update(JSON.stringify(data))
              .digest("hex"),
          }) + "\n",
          { mode: 0o600 },
        );
        const answer = schema.safeParse(r.rawData).data?.paragraphs ?? [];
        const text = (id: number) =>
          answer.filter((a) => a.id === id).length === 1
            ? answer.find((a) => a.id === id)!.spanish
            : "";
        const row = {
          commit: state.commit,
          at: r.timestamp,
          inputHash: createHash("sha256")
            .update(JSON.stringify(data))
            .digest("hex"),
          templateHash: r.templateHash,
          assembledHash: r.assembledHash,
          provider,
          model,
          flag: r.transmittedEffort,
          transmitted: r.transmittedModel,
          reported: r.effectiveModelId ?? r.effectiveModel,
          effort: r.reportedEffort,
          version: r.harnessVersion,
          ms: r.latencyMs,
          tokens: r.totalTokens,
          ok: r.ok,
          error: r.errorKind,
          covered: data.paragraphs.filter(
            (p) => text(p.id) && text(p.id) !== p.text,
          ).length,
          feminine: /\bsola\b/iu.test(text(100)),
          dialogue: text(100).startsWith("—"),
          brass: /latón/iu.test(text(101)),
          third: /tercer/iu.test(text(101)),
          blue: /azul/iu.test(text(101)),
          thought: text(102).includes("«"),
        };
        console.log(JSON.stringify(row));
        if (
          !r.ok ||
          r.transmittedModel !== model ||
          r.transmittedEffort !== "low" ||
          (provider === "antigravity" && r.effectiveModelId !== model)
        )
          break;
      }
    } finally {
      budget.release();
    }
  } finally {
    parent.release();
  }
}
if (process.argv.includes("--execute")) await execute();
else console.log({ study, context: context.length, requests: arms.length });
