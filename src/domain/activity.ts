import type { Rating } from "./decks.ts";

export const establishedReviewDays = 21;

export interface ActivityDay {
  date: string;
  reviews: number;
  newCards: number;
  cards: number;
  activeMs: number | null;
}

export interface ActivityReport {
  today: string;
  firstYear: number;
  currentStreak: number;
  bestStreak: number;
  days: ActivityDay[];
  todayActivity: ActivityDay | null;
  ratings: Partial<Record<Rating, number>>;
  establishedCards: number;
}

export function activityDate(now: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone,
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((entry) => entry.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

const dayMs = 86_400_000;
export function studyStreaks(dates: string[], today: string) {
  let previous = Number.NEGATIVE_INFINITY;
  let run = 0;
  let bestStreak = 0;
  for (const date of [...new Set(dates)].sort()) {
    if (date > today) break;
    const day = Date.parse(date);
    run = day - previous === dayMs ? run + 1 : 1;
    bestStreak = Math.max(bestStreak, run);
    previous = day;
  }
  return {
    currentStreak: Date.parse(today) - previous <= dayMs ? run : 0,
    bestStreak,
  };
}
