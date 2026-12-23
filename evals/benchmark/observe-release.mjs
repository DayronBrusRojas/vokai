// Pipe stdout to a NEW file for a read-only bind in the disposable worker.
// The observer adds no network requests and never reads the account or prompt.
import { readFileSync } from "node:fs";
const source = readFileSync("src/agents/pilot.ts", "utf8");
const hook = "telemetry = reportedTelemetry(response);";
if (source.split(hook).length !== 2) throw Error("Unexpected release adapter");
process.stdout.write(
  'import {channel} from "node:diagnostics_channel";\n' +
    source.replace(
      hook,
      hook +
        '\nchannel("vokai.benchmark.usage").publish({...telemetry,reasoningOutputTokens:response.usage?.reasoningOutputTokens??null,cacheWriteInputTokens:response.usage?.cacheWriteInputTokens??null});',
    ),
);
