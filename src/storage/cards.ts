import { cardSchema, type Card } from "../domain/contracts.ts";

export type CardQuery = (
  sql: string,
  parameters: unknown[],
) => Promise<{ rows: { payload: unknown }[] }>;

export class CardStore {
  readonly #query: CardQuery;

  constructor(query: CardQuery) {
    this.#query = query;
  }

  async insert(ownerId: string, card: Card) {
    const payload = cardSchema.parse(card);
    const result = await this.#query(
      "INSERT INTO contextual_card (owner_id, id, sense_id, revision, payload) VALUES ($1, $2, $3, $4, $5::jsonb) ON CONFLICT (owner_id, id) DO NOTHING RETURNING payload",
      [
        ownerId,
        payload.id,
        payload.senseId,
        payload.revision,
        JSON.stringify(payload),
      ],
    );
    return result.rows.length === 1;
  }

  async find(ownerId: string, cardId: string) {
    const result = await this.#query(
      "SELECT payload FROM contextual_card WHERE owner_id = $1 AND id = $2",
      [ownerId, cardId],
    );
    return result.rows[0]
      ? cardSchema.parse(result.rows[0].payload)
      : undefined;
  }
}
