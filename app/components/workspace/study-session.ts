import type { ActivityReport } from "../../../src/domain/activity";
import type { DeckDetail } from "../../../src/domain/decks";
import type { StudyOptions } from "../study/maze-options";

/**
 * Cards for today's scheduled session, honoring the learner's daily limits
 * and preferred order. Returns null when the limits are already used up.
 */
export function scheduledStudyIds(
  deck: Pick<DeckDetail, "dueIds" | "newIds" | "due">,
  options: StudyOptions,
  activity: ActivityReport,
): string[] | null {
  const today = activity.todayActivity;
  let newLeft = options.newLimit - (today?.newCards ?? 0);
  let reviewLeft =
    options.reviewLimit - ((today?.reviews ?? 0) - (today?.newCards ?? 0));
  const newIds = new Set(deck.newIds);
  const ids = deck.dueIds.filter((id) =>
    newIds.has(id) ? newLeft-- > 0 : reviewLeft-- > 0,
  );
  if (options.order !== "deck") {
    const direction = options.order === "new" ? -1 : 1;
    ids.sort(
      (a, b) => direction * (Number(newIds.has(a)) - Number(newIds.has(b))),
    );
  }
  return !ids.length && deck.due ? null : ids;
}
