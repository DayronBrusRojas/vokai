import { Pool } from "pg";

export function database() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
  const context = globalThis as typeof globalThis & { vokaiPool?: Pool };
  return (context.vokaiPool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 5,
    connectionTimeoutMillis: 5000,
  }));
}
