export function median(values: number[]) {
  if (!values.length || !values.every((x) => Number.isFinite(x) && x >= 0))
    throw Error("Missing or invalid measurement");
  const v = values.toSorted((a, b) => a - b);
  return (v[Math.floor(v.length / 2)] + v[Math.floor((v.length - 1) / 2)]) / 2;
}
export function total(values: (number | null | undefined)[]) {
  if (!values.length || values.some((v) => v == null)) return null;
  return (values as number[]).reduce((n, x) => n + x, 0);
}
export function quotaPlan(models: string[]) {
  if (new Set(models).size !== models.length) throw Error("Duplicate model");
  const cells = models.flatMap((model) =>
    ["low", "medium", "high"].map((effort) => ({ model, effort })),
  );
  // Per repeat. Each quota is a hard stop, including partial results.
  const stages = [
    { name: "calibration", repeats: 2, base: 2, repairs: 1, retries: 1 },
    {
      name: "language + mining",
      repeats: 3,
      base: 16 + 2,
      repairs: 2,
      retries: 2,
    },
    {
      name: "seeded decks",
      repeats: 3,
      base: [10, 25, 50, 100].reduce((n, x) => n + Math.ceil(x / 8), 0),
      repairs: 8,
      retries: 4,
    },
  ].map((s) => {
    const perCell = s.repeats * (s.base + s.repairs + s.retries);
    return { ...s, perCell, ceiling: cells.length * perCell };
  });
  return { mode: "proposal-only", cells, stages };
}
export function repairComparison(
  rows: { arm: string; round?: number; latencyMs: number }[],
) {
  const pairs = [1, 2].map((i) => {
    const pair = rows.filter((r) => r.round === i);
    const singles = pair.filter((r) => r.arm === "single");
    const group = pair.filter((r) => r.arm === "group");
    if (pair.length !== 3 || singles.length !== 2 || group.length !== 1)
      throw Error("Incomplete matched pair");
    return {
      single: singles[0].latencyMs + singles[1].latencyMs,
      group: group[0].latencyMs,
    };
  });
  const a = median(pairs.map((p) => p.single)),
    b = median(pairs.map((p) => p.group));
  return { pairs, a, b, reduction: ((1 - b / a) * 100).toFixed(1) };
}
