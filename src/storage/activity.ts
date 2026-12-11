import {
  activityDate,
  establishedReviewDays,
  studyStreaks,
  type ActivityDay,
} from "../domain/activity.ts";
import type { Rating } from "../domain/decks.ts";
import { database } from "./decks.ts";

export async function studyActivity(
  owner: string,
  timeZone: string,
  year: number,
  deckId: string | null,
) {
  const today = activityDate(new Date(), timeZone);
  const pool = database();
  const [
    { rows },
    {
      rows: [established],
    },
  ] = await Promise.all([
    pool.query<ActivityDay & Record<Rating, number>>(
      `WITH events AS (
       SELECT e.*, row_number() OVER (PARTITION BY card_id ORDER BY created_at, id) AS review_number
       FROM vokai_review_event e WHERE owner_id=$1
     ), local_events AS (
       SELECT *, (created_at AT TIME ZONE $2)::date AS day
       FROM events WHERE ($3::uuid IS NULL OR deck_id=$3)
     )
     SELECT day::text AS date, count(*)::int AS reviews,
       count(*) FILTER (WHERE review_number=1)::int AS "newCards",
       count(DISTINCT card_id)::int AS cards, sum(active_ms)::float8 AS "activeMs",
       count(*) FILTER (WHERE rating='again')::int AS again,
       count(*) FILTER (WHERE rating='hard')::int AS hard,
       count(*) FILTER (WHERE rating IN ('good', 'remembered'))::int AS good,
       count(*) FILTER (WHERE rating='easy')::int AS easy
     FROM local_events WHERE day <= $4::date GROUP BY day ORDER BY day`,
      [owner, timeZone, deckId, today],
    ),
    pool.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM vokai_review_state
       WHERE owner_id=$1 AND ($2::uuid IS NULL OR deck_id=$2) AND interval_days >= $3`,
      [owner, deckId, establishedReviewDays],
    ),
  ]);
  const ratings = { again: 0, hard: 0, good: 0, easy: 0 };
  const days: ActivityDay[] = [];
  let todayActivity: ActivityDay | null = null;
  for (const row of rows) {
    const { again, hard, good, easy, ...day } = row;
    if (day.date === today) todayActivity = day;
    if (!day.date.startsWith(`${year}-`)) continue;
    days.push(day);
    ratings.again += again;
    ratings.hard += hard;
    ratings.good += good;
    ratings.easy += easy;
  }
  return {
    today,
    firstYear: Number((rows[0]?.date ?? today).slice(0, 4)),
    ...studyStreaks(
      rows.map((row) => row.date),
      today,
    ),
    days,
    todayActivity,
    ratings,
    establishedCards: established.count,
  };
}
