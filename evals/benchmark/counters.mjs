// Run offline from the private study root. Only additive, nonsensitive fields.
import { readFileSync } from "node:fs";
const counters = [];
for (const study of ["matched", "reader", "literary", "aliases"]) {
  const lines = readFileSync(study + "-2026-v1/attempts.jsonl", "utf8")
    .trim()
    .split(/\r?\n/);
  for (const [i, line] of lines.entries()) {
    const r = JSON.parse(line);
    if (r.attemptNumber !== i + 1) throw Error("Slot drift");
    const counts = [
      r.inputTokens,
      r.outputTokens,
      r.cachedInputTokens,
      r.cacheWriteInputTokens,
      r.reasoningOutputTokens,
      r.totalTokens,
    ];
    if (counts.some((c) => c != null && (!Number.isSafeInteger(c) || c < 0)))
      throw Error("Invalid count");
    counters.push({
      study,
      slot: i + 1,
      at: r.timestamp,
      counts,
      quotaSnapshotPresent: r.quotaSnapshot != null,
    });
  }
}
console.log(JSON.stringify(counters));
