import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

async function schemaAfter(files: string[]) {
  const db = new PGlite();
  for (const file of files) await db.exec(await readFile(`db/${file}`, "utf8"));
  const columns = await db.query(
    `SELECT table_name, column_name, data_type, is_nullable, column_default
       FROM information_schema.columns WHERE table_schema='public'
       ORDER BY table_name, column_name`,
  );
  const constraints = await db.query(
    `SELECT conrelid::regclass::text AS table_name, conname, pg_get_constraintdef(oid) AS definition
       FROM pg_constraint WHERE connamespace='public'::regnamespace
       ORDER BY table_name, conname`,
  );
  const indexes = await db.query(
    "SELECT indexname, indexdef FROM pg_indexes WHERE schemaname='public' ORDER BY indexname",
  );
  await db.close();
  return {
    columns: columns.rows,
    constraints: constraints.rows,
    indexes: indexes.rows,
  };
}

test("production order (026 before 024 and 025) yields the fresh-install schema", async () => {
  const files = (await readdir("db")).filter((f) => f.endsWith(".sql")).sort();
  const late = ["024_prompt_traceability.sql", "025_error_kind.sql"];
  const codex = "026_codex_agent.sql";
  assert.ok([...late, codex].every((file) => files.includes(file)));
  const production = [
    ...files.filter((file) => file < "024"),
    codex,
    ...late,
    ...files.filter((file) => file > codex),
  ];
  assert.equal(production.length, files.length);
  assert.deepEqual(await schemaAfter(production), await schemaAfter(files));
});
