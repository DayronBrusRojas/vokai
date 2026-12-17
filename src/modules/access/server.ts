import { createHash, randomBytes } from "node:crypto";
import { database } from "../../storage/database.ts";
import { credentials, verify } from "./services/password.ts";
export { credentials, makeVerifier } from "./services/password.ts";

export const lifetime = 7 * 24 * 60 * 60;
export const secure = process.env.VOKAI_SECURE_COOKIE === "1";
export const sessionName = secure ? "__Host-vokai" : "vokai_local";
export const cookieOptions = {
  httpOnly: true,
  secure,
  sameSite: "lax",
  path: "/",
} as const;

export function trustedWrite(request: Request) {
  const host = request.headers.get("host");
  if (
    !host ||
    (!secure && !/^(?:localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host))
  )
    return false;
  return (
    request.headers.get("origin") ===
      (secure ? "https://" : "http://") + host &&
    (request.headers.get("sec-fetch-site") ?? "same-origin") === "same-origin"
  );
}

function digest(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
export async function sessionOwner(
  token?: string,
): Promise<string | undefined> {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return;
  const { rows } = await database().query<{ owner_id: string }>(
    "SELECT owner_id FROM vokai_session WHERE digest=$1 AND expires_at>now()",
    [digest(token)],
  );
  return rows[0]?.owner_id;
}
export async function revoke(token: string) {
  await database().query("DELETE FROM vokai_session WHERE digest=$1", [
    digest(token),
  ]);
}

// Reserve a slot before the expensive hash, even for unknown emails.
export async function signIn(input: unknown) {
  const parsed = credentials.safeParse(input);
  if (!parsed.success) return;
  const db = database();
  const { rows } = await db.query<{
    email: string;
    owner_id: string;
    salt: string;
    verifier: string;
  }>(`
 UPDATE vokai_owner SET
 attempts=CASE WHEN window_start <= now()-interval '1 minute' THEN 1 ELSE attempts+1 END,
 window_start=CASE WHEN window_start <= now()-interval '1 minute' THEN now() ELSE window_start END
 WHERE attempts<5 OR window_start <= now()-interval '1 minute'
 RETURNING email,owner_id,salt,verifier`);
  const account = rows[0];
  if (!account) return "limited";
  if (
    !(await verify(parsed.data.password, account.salt, account.verifier)) ||
    parsed.data.email !== account.email
  )
    return;
  const token = randomBytes(32).toString("hex");
  const result = await db.query(
    `
 WITH clean AS (DELETE FROM vokai_session WHERE expires_at<=now()),
 verified AS (UPDATE vokai_owner SET attempts=0 WHERE owner_id=$1 AND verifier=$2 RETURNING owner_id)
 INSERT INTO vokai_session (digest,owner_id,expires_at)
 SELECT $3,owner_id,now()+$4*interval '1 second' FROM verified`,
    [account.owner_id, account.verifier, digest(token), lifetime],
  );
  if (result.rowCount) return token;
}
