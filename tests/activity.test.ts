import assert from "node:assert/strict";
import test from "node:test";
import { activityDate, studyStreaks } from "../src/domain/activity.ts";

test("groups review dates in the learner's timezone", () => {
  const time = new Date("2026-01-01T02:00:00Z");
  assert.equal(activityDate(time, "America/Bogota"), "2025-12-31");
  assert.equal(activityDate(time, "UTC"), "2026-01-01");
});

test("keeps yesterday's streak until the end of today and preserves the best run", () => {
  const activity = [
    "2025-12-31",
    "2026-01-01",
    "2026-01-01",
    "2026-01-02",
    "2026-01-06",
  ];
  assert.deepEqual(studyStreaks(activity, "2026-01-02"), {
    currentStreak: 3,
    bestStreak: 3,
  });
  assert.deepEqual(studyStreaks(activity, "2026-01-07"), {
    currentStreak: 1,
    bestStreak: 3,
  });
  assert.deepEqual(studyStreaks(activity, "2026-01-08"), {
    currentStreak: 0,
    bestStreak: 3,
  });
});
