import { studyCardSchema, type ManualCard } from "../../domain/decks.ts";
import { database } from "../database.ts";
import { inDeck, type DeckRow } from "./types.ts";

export async function deleteCard(owner: string, deck: string, id: string) {
  return inDeck(owner, deck, async (client, cards) => {
    const filtered = cards.filter((card) => card.id !== id);
    if (filtered.length === cards.length) return false;
    await client.query(
      "DELETE FROM vokai_review_event WHERE owner_id=$1 AND deck_id=$2 AND card_id=$3",
      [owner, deck, id],
    );
    await client.query(
      "DELETE FROM vokai_review_state WHERE owner_id=$1 AND deck_id=$2 AND card_id=$3",
      [owner, deck, id],
    );
    await client.query(
      "UPDATE vokai_deck SET cards=$3 WHERE owner_id=$1 AND id=$2",
      [owner, deck, JSON.stringify(filtered)],
    );
    return true;
  });
}

export async function reorderCard(
  owner: string,
  deck: string,
  id: string,
  direction: "up" | "down",
) {
  return inDeck(owner, deck, async (client, cards) => {
    const index = cards.findIndex((card) => card.id === id);
    if (index < 0) return false;
    const target = direction === "up" ? index - 1 : index + 1;
    if (target < 0 || target >= cards.length) return true;
    const copy = [...cards];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    await client.query(
      "UPDATE vokai_deck SET cards=$3 WHERE owner_id=$1 AND id=$2",
      [owner, deck, JSON.stringify(copy)],
    );
    return true;
  });
}

export async function addManualCard(
  owner: string,
  deck: string,
  input: ManualCard,
) {
  return inDeck(owner, deck, async (client, cards) => {
    const existing = cards.find((card) => card.id === input.id);
    if (existing) return existing;
    const unknown = { origin: "unknown" };
    const card = studyCardSchema.parse({
      ...input,
      senseId: input.id,
      evidence: {
        ...input.evidence,
        sentenceId: "manual",
        start: 0,
        originalQuote: input.evidence.text,
      },
      examples: [input.example],
      classification: {
        cefr: unknown,
        frequency: unknown,
        register: unknown,
        priority: unknown,
        ipa: unknown,
      },
      revision: 1,
      difficulty: "medium",
      tags: [],
      imageStatus: "unavailable",
      audioStatus: "unavailable",
      sourceUrl: null,
    });
    await client.query(
      "UPDATE vokai_deck SET cards=$3 WHERE owner_id=$1 AND id=$2",
      [owner, deck, JSON.stringify([...cards, card])],
    );
    return card;
  });
}

export async function moveCard(
  owner: string,
  source: string,
  target: string,
  id: string,
) {
  if (source === target) return false;
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<
      Pick<DeckRow, "id" | "cards" | "source_url">
    >(
      "SELECT id, cards, source_url FROM vokai_deck WHERE owner_id=$1 AND id=ANY($2::uuid[]) AND stage='completed' AND target_deck_id IS NULL ORDER BY id FOR UPDATE",
      [owner, [source, target]],
    );
    const from = rows.find((row) => row.id === source);
    const to = rows.find((row) => row.id === target);
    const card = from?.cards.find((item) => item.id === id);
    if (
      !from ||
      !to ||
      !card ||
      to.cards.some((item) => item.id === id || item.senseId === card.senseId)
    ) {
      await client.query("ROLLBACK");
      return false;
    }
    await client.query(
      "UPDATE vokai_deck SET cards=CASE WHEN id=$2 THEN $4::jsonb ELSE $5::jsonb END WHERE owner_id=$1 AND id IN ($2,$3)",
      [
        owner,
        source,
        target,
        JSON.stringify(from.cards.filter((item) => item.id !== id)),
        JSON.stringify([
          ...to.cards,
          {
            ...card,
            sourceUrl:
              card.sourceUrl === undefined ? from.source_url : card.sourceUrl,
          },
        ]),
      ],
    );
    await client.query(
      "UPDATE vokai_review_state SET deck_id=$4 WHERE owner_id=$1 AND deck_id=$2 AND card_id=$3",
      [owner, source, id, target],
    );
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
