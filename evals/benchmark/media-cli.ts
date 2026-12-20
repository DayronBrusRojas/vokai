import { runMediaBenchmark } from "./media.ts";

const report = await runMediaBenchmark();
process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
