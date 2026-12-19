import { readRows, writePatch } from "./data-access/preferences.repository.ts";
import { resolvePreferences, type Scope } from "./policy.ts";
import { changeSchema } from "./schemas/preferences.schema.ts";

export async function preferenceSnapshot(owner: string) {
  return { owner, rows: await readRows(owner) };
}

export async function preferencesFor(owner: string, scope: Scope = "global") {
  return resolvePreferences(await readRows(owner, scope), scope).effective;
}
export async function changePreferences(owner: string, input: unknown) {
  const parsed = changeSchema.safeParse(input);
  if (!parsed.success || parsed.data.owner !== owner)
    return { status: 400 as const };
  const row = await writePatch(parsed.data);
  return row ? { status: 200 as const, row } : { status: 409 as const };
}
