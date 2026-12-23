import { pathToFileURL } from "node:url";
import {
  benchmarkModes,
  deckSizes,
  runDeckBenchmark,
  type BenchmarkMode,
} from "./decks.ts";

function readOptions(args: string[]) {
  const options: {
    sizes?: number[];
    modes?: BenchmarkMode[];
    repetitions?: number;
    delayMs?: number;
  } = {};
  for (let index = 0; index < args.length; index++) {
    const argument = args[index];
    const value = args[index + 1] ?? "";
    if (argument === "--sizes") {
      options.sizes = value.split(",").map(Number);
      index++;
    } else if (argument === "--modes") {
      options.modes = value.split(",") as BenchmarkMode[];
      index++;
    } else if (argument === "--repetitions") {
      options.repetitions = Number(value);
      index++;
    } else if (argument === "--delay-ms") {
      options.delayMs = Number(value);
      index++;
    } else if (argument === "--help") {
      console.log(
        "Usage: node --experimental-strip-types evals/benchmark/decks-cli.ts [--sizes 10,25,50,100] [--modes valid,missing,failed] [--repetitions 3] [--delay-ms 1]",
      );
      process.exit(0);
    } else {
      throw new Error(`Unknown option: ${argument}`);
    }
  }
  if (
    options.sizes?.some(
      (size) => !deckSizes.includes(size as (typeof deckSizes)[number]),
    )
  ) {
    throw new Error(`Sizes must be selected from ${deckSizes.join(", ")}.`);
  }
  if (options.modes?.some((mode) => !benchmarkModes.includes(mode))) {
    throw new Error(
      `Modes must be selected from ${benchmarkModes.join(", ")}.`,
    );
  }
  if (
    (options.repetitions !== undefined &&
      (!Number.isInteger(options.repetitions) || options.repetitions < 1)) ||
    (options.delayMs !== undefined &&
      (!Number.isFinite(options.delayMs) || options.delayMs < 0))
  ) {
    throw new Error(
      "Repetitions must be positive and delay must be non-negative.",
    );
  }
  return options;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  console.log(
    JSON.stringify(
      await runDeckBenchmark(readOptions(process.argv.slice(2))),
      null,
      2,
    ),
  );
}
