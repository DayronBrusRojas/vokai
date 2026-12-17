import type { StudyCard } from "../../domain/decks.ts";
import type {
  ReadingDeck,
  ReadingPosition,
  ReadingView,
} from "../../domain/reading.ts";
import { database } from "../decks.ts";
import {
  chapterOutline,
  getChapter,
  materialize,
  readingColumns,
  summarize,
  type ReadingRow,
} from "./records.ts";
import { matchesLookup, termRow, type LookupRow } from "./vocabulary.ts";
export async function getReading(
  owner: string,
  id: string,
  chapter?: number,
): Promise<ReadingView | undefined> {
  const {
    rows: [row],
  } = await database().query<ReadingRow>(
    `SELECT ${readingColumns} FROM vokai_reading r LEFT JOIN vokai_document_analysis a ON a.owner_id=r.owner_id AND a.id=r.analysis_id WHERE r.owner_id=$1 AND r.id=$2`,
    [owner, id],
  );
  if (!row) return;
  await materialize(owner, row);
  const number = chapter ?? row.position_chapter;
  const { rows: terms } = await database().query<LookupRow>(
    `SELECT l.*,s.meaning,s.lookup_id=l.id AS saved_occurrence,s.prepared_entry IS NOT NULL AS prepared, CASE
       WHEN v.status='known' THEN 'known' WHEN d.card_id IS NOT NULL THEN 'learning'
       WHEN s.lookup_id IS NOT NULL THEN 'saved' ELSE 'consulted' END AS status
    FROM vokai_reader_lookup l
    LEFT JOIN vokai_reading_selection s ON s.owner_id=l.owner_id AND s.reading_id=l.reading_id AND s.sense_key=l.resolution->>'senseKey'
    LEFT JOIN vokai_personal_vocabulary v ON v.owner_id=l.owner_id AND v.sense_key=l.resolution->>'senseKey'
    LEFT JOIN LATERAL (SELECT c->>'id' AS card_id FROM vokai_deck deck CROSS JOIN LATERAL jsonb_array_elements(deck.cards) c
      WHERE deck.owner_id=l.owner_id AND deck.id=$4 AND c->'readingReference'->>'id'=l.reading_id::text
        AND EXISTS (SELECT 1 FROM vokai_review_state review WHERE review.owner_id=deck.owner_id AND review.deck_id=deck.id AND review.card_id::text=c->>'id')
        AND (c->'readingReference'->>'chapter')::int=l.chapter AND (c->'readingReference'->>'paragraph')::int=l.paragraph
        AND (c->'readingReference'->>'offset')::int=l.start_offset LIMIT 1) d ON true
    WHERE l.owner_id=$1 AND l.reading_id=$2 AND (l.chapter=$3 OR s.lookup_id=l.id OR v.status='known') AND l.resolution IS NOT NULL
    ORDER BY l.chapter,l.paragraph,l.start_offset`,
    [owner, id, number, row.deck_id],
  );
  const { rows: linked } = await database().query<
    ReadingDeck & { cards: StudyCard[] }
  >(
    `SELECT d.id,d.input->>'title' AS title,d.stage,jsonb_array_length(d.cards) AS total,d.cards
       FROM vokai_reading_deck_link link
       JOIN vokai_deck d ON d.owner_id=link.owner_id AND d.id=link.deck_id
       WHERE link.owner_id=$1 AND link.reading_id=$2 ORDER BY (d.id=$3) DESC, link.created_at`,
    [owner, id, row.deck_id],
  );
  return {
    ...summarize(row),
    chapters: row.chapters.map(chapterOutline),
    chapter: row.chapters[number],
    terms: terms.map((row) => ({
      ...termRow(row),
      deckIds: linked
        .filter((deck) =>
          deck.cards.some((card) => matchesLookup(card, row, id)),
        )
        .map((deck) => deck.id),
    })),
    linkedDecks: linked.map(({ id, title, total, stage }) => ({
      id,
      title,
      total,
      stage,
    })),
  };
}

export async function saveReadingPosition(
  owner: string,
  id: string,
  position: ReadingPosition,
) {
  const chapter = await getChapter(owner, id, position.chapter);
  const p = chapter?.paragraphs[position.paragraph];
  if (!p || p.length < position.offset) return false;
  await database().query(
    `UPDATE vokai_reading SET position_chapter=$3,position_paragraph=$4,position_offset=$5,position_percent=$6,
    position_version=$7,active_ms=active_ms+$8,last_read_at=now() WHERE owner_id=$1 AND id=$2 AND position_version<$7`,
    [
      owner,
      id,
      position.chapter,
      position.paragraph,
      position.offset,
      position.fraction,
      position.version,
      position.activeMs ?? 0,
    ],
  );
  return true;
}
