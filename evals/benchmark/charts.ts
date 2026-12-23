import {
  renderMaintainabilityEvolutionChart,
  renderOptimizationsBeforeAfterChart,
} from "./charts-engineering.ts";
import {
  renderLatencyByModelChart,
  renderQualityVsSpeedChart,
  renderReasoningEffortChart,
} from "./charts-models-latency.ts";
import {
  renderGroupedVsIndividualTranslationChart,
  renderSemanticCuesChart,
  renderTokensPerExactCardChart,
} from "./charts-models-quality.ts";
import {
  renderDeckScalingChart,
  renderRepairBurdenChart,
  renderRepeatedOccurrenceChart,
} from "./charts-scaling.ts";

export interface BenchmarkChartArtifact {
  id: string;
  filePath: string;
  svg: string;
}

const CHART_DIR = "docs/benchmark/2026/charts";

export function generateAllBenchmarkCharts(): BenchmarkChartArtifact[] {
  return [
    {
      id: "latency-by-model",
      filePath: `${CHART_DIR}/latency-by-model.svg`,
      svg: renderLatencyByModelChart(),
    },
    {
      id: "semantic-cues-by-config",
      filePath: `${CHART_DIR}/semantic-cues-by-config.svg`,
      svg: renderSemanticCuesChart(),
    },
    {
      id: "quality-vs-speed",
      filePath: `${CHART_DIR}/quality-vs-speed.svg`,
      svg: renderQualityVsSpeedChart(),
    },
    {
      id: "tokens-per-exact-card",
      filePath: `${CHART_DIR}/tokens-per-exact-card.svg`,
      svg: renderTokensPerExactCardChart(),
    },
    {
      id: "reasoning-effort-effect",
      filePath: `${CHART_DIR}/reasoning-effort-effect.svg`,
      svg: renderReasoningEffortChart(),
    },
    {
      id: "grouped-vs-individual-translation",
      filePath: `${CHART_DIR}/grouped-vs-individual-translation.svg`,
      svg: renderGroupedVsIndividualTranslationChart(),
    },
    {
      id: "deck-scaling-controlled",
      filePath: `${CHART_DIR}/deck-scaling-controlled.svg`,
      svg: renderDeckScalingChart(),
    },
    {
      id: "repair-burden",
      filePath: `${CHART_DIR}/repair-burden.svg`,
      svg: renderRepairBurdenChart(),
    },
    {
      id: "repeated-occurrence-ablation",
      filePath: `${CHART_DIR}/repeated-occurrence-ablation.svg`,
      svg: renderRepeatedOccurrenceChart(),
    },
    {
      id: "optimizations-before-after",
      filePath: `${CHART_DIR}/optimizations-before-after.svg`,
      svg: renderOptimizationsBeforeAfterChart(),
    },
    {
      id: "maintainability-evolution",
      filePath: `${CHART_DIR}/maintainability-evolution.svg`,
      svg: renderMaintainabilityEvolutionChart(),
    },
  ];
}
