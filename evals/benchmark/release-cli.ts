// Run only in a one-off release worker with the central ledger mounted.
// No deck or review writes. Routing and generation are the released code.
import { agentFailureKind } from "../../src/domain/agent-runtime.ts";
import { resolve } from "node:path";
import { access, writeFile, mkdir } from "node:fs/promises";
import { pilotLanguageModel, pilotCall } from "../../src/agents/pilot.ts";
import { resolveRoute } from "../../src/modules/agent-connections/server.ts";
import { learningTask } from "../../src/agents/learning-task.ts";
import { generateDeck } from "../../src/workflow/generate.ts";
import { normalizePassage } from "../../src/domain/stages.ts";
import {
  createRequestBudget,
  GLOBAL_REQUEST_CEILING,
} from "../runners/budget-ledger.ts";

const words =
  "lantern beacon anchor compass pencil mirror wallet helmet bucket bottle basket ticket blanket ribbon envelope kettle whistle hammer ladder candle shovel jacket notebook umbrella scarf".split(
    " ",
  );
const root = resolve("evals/results/local");
const dir = resolve(root, "release-pr4-v2");
const owner = process.env.VOKAI_PERSONAL_WORKSPACE_ID;
async function execute() {
  if (!owner || process.env.VOKAI_EVAL_COMMIT !== "50a070c")
    throw Error("Expected deployed release");
  const ledgerPath = resolve(root, "live-requests.budget.json");
  await access(ledgerPath);
  const parent = createRequestBudget(GLOBAL_REQUEST_CEILING, { ledgerPath });
  try {
    if (parent.pending().length || parent.snapshot().consumed !== 83)
      throw Error("Wrong checkpoint");
    await mkdir(dir, { recursive: true });
    const budget = createRequestBudget(16, {
      parent,
      ledgerPath: resolve(dir, "budget.json"),
    });
    try {
      if (budget.snapshot().consumed) throw Error("Never replay spent slots");
      const route = await resolveRoute(owner);
      if (route.ref !== "codex" || route.mode !== "fast" || route.model)
        throw Error("Routing changed");
      await pilotCall("/check", "POST", undefined, undefined, route.ref);
      const provider = await pilotLanguageModel(owner);
      if (provider.id !== route.provider) throw Error("Unexpected provider");
      const dispatch = provider.generate.bind(provider);
      let stopped = false;
      for (const size of [10, 25]) {
        const text = words
          .slice(0, size)
          .map((word) => "I found the old " + word + " near the gate.")
          .join(" ");
        const candidates = normalizePassage(text).sentences.map((s, i) => ({
          lemma: words[i],
          form: words[i],
          sentenceId: s.id,
        }));
        const calls: { task: string; ms: number; ok: boolean }[] = [];
        provider.generate = async (input, signal) => {
          if (stopped) throw Error("Arm stopped");
          const task = input.prompt?.taskId ?? learningTask(input.outputSchema);
          const claim = budget.claim(
            "release-pr4-" + size + "-" + task,
            provider.id,
          );
          const start = performance.now();
          let ok = false;
          let errorKind: string | null = null;
          try {
            const data = await dispatch(input, signal);
            ok = true;
            return data;
          } catch (error) {
            errorKind = agentFailureKind(error);
            stopped = errorKind !== "invalid";
            throw error;
          } finally {
            budget.settle(claim, { ok, errorKind });
            calls.push({ task, ok, ms: Math.round(performance.now() - start) });
          }
        };
        const start = performance.now();
        const result = await generateDeck(
          {
            requestId: crypto.randomUUID(),
            title: "Release timing",
            level: "B2",
            maxCards: size,
            source: { kind: "text", text },
            voice: "af_heart",
            speed: 1,
          },
          async () => {},
          new AbortController().signal,
          {
            plan: { text, sourceUrl: null, candidates },
            searches: [],
            skipAudio: true,
            languageModel: provider,
          },
        );
        const m = result.progress.metrics;
        const row = {
          commit: process.env.VOKAI_EVAL_COMMIT,
          at: new Date().toISOString(),
          provider: provider.id,
          mode: route.mode,
          size,
          calls,
          elapsedMs: Math.round(performance.now() - start),
          firstMs: m?.timeToFirstCardMs,
          linguisticMs: m?.linguisticCompletedMs,
          repairs: m?.repairCalls ?? 0,
          published: result.cards.length,
          duplicates:
            result.cards.length -
            new Set(result.cards.map((c) => c.lemma)).size,
          exact: result.cards.filter(
            (c) =>
              text.slice(
                c.evidence.start,
                c.evidence.start + c.evidence.text.length,
              ) === c.evidence.text &&
              c.evidence.targetOffset !== undefined &&
              c.evidence.text.slice(
                c.evidence.targetOffset,
                c.evidence.targetOffset + c.originalForm.length,
              ) === c.originalForm,
          ).length,
        };
        await writeFile(resolve(dir, size + ".json"), JSON.stringify(row), {
          flag: "wx",
          mode: 0o600,
        });
        console.log(JSON.stringify(row));
        if (stopped) break;
      }
    } finally {
      budget.release();
    }
  } finally {
    parent.release();
  }
}
if (process.argv.includes("--execute"))
  await execute().catch((e) => {
    console.error(
      "Stopped",
      agentFailureKind(e),
      e instanceof Error ? e.name : "unknown",
    );
    process.exitCode = 1;
  });
