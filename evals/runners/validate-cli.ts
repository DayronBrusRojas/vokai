import { loadPilotDataset } from "../datasets/load.ts";

const result = await loadPilotDataset({ checkPilotQuotas: true });
console.log(
  JSON.stringify(
    {
      valid: result.valid,
      version: result.version,
      hash: result.hash,
      counts: result.counts,
      warnings: result.warnings,
      errors: result.errors,
    },
    null,
    2,
  ),
);
if (!result.valid) process.exit(1);
