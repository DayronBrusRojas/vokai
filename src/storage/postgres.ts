import { Pool } from "pg";
import { CardStore } from "./cards.ts";

export function connectPostgres(connectionString: string) {
  const pool = new Pool({ connectionString });
  const cards = new CardStore((sql, parameters) => pool.query(sql, parameters));
  return { cards, close: () => pool.end() };
}
