import { readdir, readFile } from "node:fs/promises";
import { database } from "../src/storage/decks.ts";
import { seedDictionaryIfEmpty } from "../src/storage/dictionary-seed.ts";

const pool = database();
const client = await pool.connect();
try {
  const encoding = await client.query<{ server_encoding: string }>(
    "SHOW server_encoding",
  );
  const serverEncoding = encoding.rows[0]?.server_encoding?.toUpperCase();
  if (serverEncoding && serverEncoding !== "UTF8") {
    throw new Error(
      `PostgreSQL debe usar codificación UTF8 para almacenar fonética IPA (actual: ${serverEncoding}). Crea una base UTF8 con: CREATE DATABASE vokai TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C';`,
    );
  }
  await client.query("BEGIN");
  await client.query("SELECT pg_advisory_xact_lock(427193)");
  await client.query(
    "CREATE TABLE IF NOT EXISTS vokai_migration (filename text PRIMARY KEY)",
  );
  for (const file of (await readdir("db"))
    .filter((name) => name.endsWith(".sql"))
    .sort()) {
    const result = await client.query(
      "SELECT 1 FROM vokai_migration WHERE filename=$1",
      [file],
    );
    if (result.rowCount) continue;
    await client.query(await readFile("db/" + file, "utf8"));
    await client.query("INSERT INTO vokai_migration(filename) VALUES($1)", [
      file,
    ]);
    console.log(file);
  }
  const seeded = await seedDictionaryIfEmpty(client).catch((error) => {
    console.warn("No se pudo precargar el diccionario en PostgreSQL:", error);
    return 0;
  });
  if (seeded > 0) console.log(`dictionary:${seeded}`);
  await client.query("COMMIT");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await pool.end();
}
