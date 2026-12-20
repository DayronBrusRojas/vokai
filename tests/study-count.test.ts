import assert from "node:assert/strict";
import test from "node:test";
import { studyCount } from "../app/components/study/study-count.ts";

test("study and calendar counts use singular Spanish only for one", () => {
  assert.equal(studyCount(1, "new"), "1 nueva");
  assert.equal(studyCount(0, "new"), "0 nuevas");
  assert.equal(studyCount(1, "review"), "1 repaso");
  assert.equal(studyCount(21, "review"), "21 repasos");
  assert.equal(studyCount(1, "day"), "1 día");
  assert.equal(studyCount(2, "day"), "2 días");
  assert.equal(studyCount(1, "studied"), "1 tarjeta nueva estudiada");
  assert.equal(studyCount(0, "studied"), "0 tarjetas nuevas estudiadas");
});
