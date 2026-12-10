export function nextReview(
  now: Date,
  rating: "again" | "remembered" | "hard" | "good" | "easy",
  previousDays: number,
) {
  const multiplier = rating === "hard" ? 1.2 : rating === "easy" ? 3 : 2;
  const minimum = rating === "easy" ? 3 : 1;
  const intervalDays =
    rating === "again"
      ? 0
      : Math.min(90, Math.max(minimum, Math.round(previousDays * multiplier)));
  const waitMs = intervalDays ? intervalDays * 86_400_000 : 600_000;
  return {
    dueAt: new Date(now.getTime() + waitMs),
    intervalDays,
    version: "fixed-v2",
  };
}
