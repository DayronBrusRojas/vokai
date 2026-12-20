import { repairStudy, repairHash, repairPlan } from "./repair.ts";
if (process.argv.includes("--execute"))
  throw Error("Closed study. Replay the archived captures instead.");
console.log({
  study: repairStudy,
  datasetHash: repairHash,
  requests: repairPlan.length,
  order: repairPlan.map((p) => p.label),
  retries: 0,
});
