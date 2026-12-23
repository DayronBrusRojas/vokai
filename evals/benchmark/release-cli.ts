// Run only in a one-off release worker with the central ledger mounted.
// No deck or review writes. Routing and generation are the released code.
import { agentFailureKind } from "../../src/domain/agent-runtime.ts";
import { channel } from "node:diagnostics_channel";
import { appendFile } from "node:fs/promises";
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
const dir = resolve(root, "release-trace-v1");
const owner = process.env.VOKAI_PERSONAL_WORKSPACE_ID;
async function execute() {
  if (!owner || process.env.VOKAI_EVAL_COMMIT !== "50a070c")
    throw Error("Expected deployed release");
  const ledgerPath = resolve(root, "live-requests.budget.json");
  await access(ledgerPath);
  const parent = createRequestBudget(GLOBAL_REQUEST_CEILING, { ledgerPath });
  try {
    if (parent.pending().length || parent.snapshot().consumed !== 115)
      throw Error("Wrong checkpoint");
    await mkdir(dir, { recursive: true });
    for (const size of [10, 25]) {
      const budget = createRequestBudget(size === 10 ? 11 : 22, {
        parent,
        ledgerPath: resolve(dir, size + ".budget.json"),
      });
      try {
        if (budget.snapshot().consumed) throw Error("Never replay spent slots");
        const route = await resolveRoute(owner);
        if (route.ref !== "codex" || route.mode !== "fast" || route.model)
          throw Error("Routing changed");
        await pilotCall("/check", "POST", undefined, undefined, route.ref);
        const provider = await pilotLanguageModel(owner);
        if (
          provider.id !== route.provider ||
          provider.billingMode !== "existing-plan" ||
          provider.requiresApiKey
        )
          throw Error("Unexpected provider");
        const dispatch = provider.generate.bind(provider);
        let stopped = false;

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
          const activity = await pilotCall<{ busy: boolean }>(
            "/activity",
            "GET",
            undefined,
            undefined,
            route.ref,
          );
          if (activity.busy !== false) {
            stopped = true;
            throw Error("Service in use");
          }
          const task = input.prompt?.taskId ?? learningTask(input.outputSchema);
          const claim = budget.claim(
            "release-trace-" + size + "-" + task,
            provider.id,
          );
          const start = performance.now();
          let ok = false;
          let response: unknown = null;
          const observed: unknown[] = [];
          const usage = channel("vokai.benchmark.usage");
          const collect = (value: unknown) => {
            observed.push(value);
          };
          usage.subscribe(collect);
          let errorKind: string | null = null;
          try {
            const data = await dispatch(input, signal);
            response = data;
            ok = true;
            return data;
          } catch (error) {
            errorKind = agentFailureKind(error);
            stopped = errorKind !== "invalid";
            throw error;
          } finally {
            usage.unsubscribe(collect);
            const ms = Math.round(performance.now() - start);
            budget.settle(claim, { ok, errorKind });
            calls.push({ task, ok, ms });
            await appendFile(
              resolve(dir, "attempts.jsonl"),
              JSON.stringify({
                attempt: claim.parentAttempt,
                at: new Date().toISOString(),
                size,
                task,
                ok,
                ms,
                errorKind,
                input: input.data,
                response,
                observed,
              }) + "\n",
              { mode: 0o600 },
            );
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
      } catch (error) {
        if (
          budget.snapshot().remaining !== 0 ||
          !budget
            .claims()
            .every((c) => c.outcome === "ok" || c.errorKind === "invalid")
        )
          throw error;
        console.log("Arm capped", size);
      } finally {
        budget.release();
      }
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
