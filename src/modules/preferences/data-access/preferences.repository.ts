import { database } from "../../../storage/database.ts";
import { rowSchema } from "../schemas/preferences.schema.ts";
import type { Change, Scope } from "../policy.ts";

export async function readRows(owner: string, scope?: Scope) {
  const result = await database().query(
    "SELECT scope,settings,revision FROM vokai_preference WHERE owner_id=$1 AND ($2::text IS NULL OR scope='global' OR scope=$2)",
    [owner, scope ?? null],
  );
  return rowSchema.array().parse(result.rows);
}

/** PostgreSQL locks the conflicting row and compares only the fields the client saw. */
export async function writePatch({ owner, scope, expected, changes }: Change) {
  const { rows } = await database().query(
    `INSERT INTO vokai_preference AS current_prefs (owner_id,scope,settings)
    SELECT $1,$2,jsonb_strip_nulls($3::jsonb)
    WHERE $2='global' OR
      ($2 LIKE 'reading:%' AND EXISTS(SELECT 1 FROM vokai_reading WHERE owner_id=$1 AND id=$5)) OR
      ($2 LIKE 'deck:%' AND EXISTS(SELECT 1 FROM vokai_deck WHERE owner_id=$1 AND id=$5))
    ON CONFLICT (owner_id,scope) DO UPDATE
      SET settings=jsonb_strip_nulls(current_prefs.settings || $3::jsonb),
          revision=current_prefs.revision+1
      WHERE NOT EXISTS (
        SELECT 1 FROM jsonb_each($4::jsonb) e
        WHERE coalesce(current_prefs.settings->e.key,'null'::jsonb) <> e.value
      )
    RETURNING scope,settings,revision`,
    [
      owner,
      scope,
      JSON.stringify(changes),
      JSON.stringify(expected),
      scope.split(":")[1] ?? null,
    ],
  );
  return rows.length ? rowSchema.parse(rows[0]) : undefined;
}
