import { readdir, readFile } from "node:fs/promises";
import { database } from "../src/storage/decks.ts";

const pool = database();
const client = await pool.connect();
try {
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
  await client.query("COMMIT");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await pool.end();
}
