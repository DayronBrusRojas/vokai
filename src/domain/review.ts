export function nextReview(
  now: Date,
  rating: "again" | "remembered",
  previousDays: number,
) {
  const intervalDays =
    rating === "again" ? 0 : Math.min(90, Math.max(1, previousDays * 2));
  const waitMs = intervalDays ? intervalDays * 86_400_000 : 600_000;
  return {
    dueAt: new Date(now.getTime() + waitMs),
    intervalDays,
    version: "fixed-v1",
  };
}
