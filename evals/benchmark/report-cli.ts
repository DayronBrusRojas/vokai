import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import catalog from "../../docs/benchmark/2026/catalog.json" with { type: "json" };
import { generateAllBenchmarkCharts } from "./charts.ts";
import { quotaPlan } from "./report.ts";
import {
  buildFull2026Report,
  buildReadmeBenchmarkSection,
} from "./report-sections.ts";

const README_MARKER_PATTERN =
  /<!-- benchmark:start -->[\s\S]*?<!-- benchmark:end -->/;

function normalizeLineEndings(content: string): string {
  return content.replaceAll("\r\n", "\n").trimEnd() + "\n";
}

function collectCatalogModels(): string[] {
  return catalog.flatMap(
    (entry) =>
      entry.models?.map((model) => model.id) ??
      entry.options
        ?.find((option) => option.category === "model")
        ?.options.map((model) => model.id) ??
      [],
  );
}

async function syncFile(
  filePath: string,
  expectedContent: string,
  checkOnly: boolean,
): Promise<void> {
  const normalized = normalizeLineEndings(expectedContent);
  if (checkOnly) {
    let existing: string;
    try {
      existing = normalizeLineEndings(await readFile(filePath, "utf8"));
    } catch {
      throw new Error(`Missing generated file: ${filePath}`);
    }
    if (existing !== normalized) {
      throw new Error(`Stale generated file: ${filePath}`);
    }
    return;
  }
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, normalized, "utf8");
}

async function main(): Promise<void> {
  if (process.argv.includes("--plan")) {
    console.log(JSON.stringify(quotaPlan(collectCatalogModels()), null, 2));
    return;
  }

  const checkOnly = process.argv.includes("--check");
  const readmeSection = buildReadmeBenchmarkSection();
  const fullReport = buildFull2026Report();

  const currentReadme = normalizeLineEndings(
    await readFile("README.md", "utf8"),
  );
  if (!README_MARKER_PATTERN.test(currentReadme)) {
    throw new Error(
      "Missing <!-- benchmark:start/end --> markers in README.md",
    );
  }
  const updatedReadme = currentReadme.replace(
    README_MARKER_PATTERN,
    readmeSection,
  );

  await syncFile("README.md", updatedReadme, checkOnly);
  await syncFile("docs/benchmark/2026/README.md", fullReport, checkOnly);
  const charts = generateAllBenchmarkCharts();
  for (const chart of charts) {
    await syncFile(chart.filePath, chart.svg, checkOnly);
  }

  console.log(
    `2026.1 public tables and ${charts.length} charts ${checkOnly ? "verified" : "generated"}`,
  );
}

await main();
