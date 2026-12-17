import { z } from "zod";
import { database } from "../src/storage/database.ts";
import { credentials, makeVerifier } from "../src/modules/access/server.ts";

// Read from a protected pipe only. No password arguments or credential logging.
const parts: Buffer[] = [];
for await (const chunk of process.stdin) parts.push(chunk);
function parseInput() {
  try {
    return JSON.parse(Buffer.concat(parts).toString("utf8"));
  } catch {
    return null;
  }
}
const input = credentials.safeParse(parseInput());
const owner = z.uuid().safeParse(process.env.VOKAI_PERSONAL_WORKSPACE_ID);
if (!owner.success || !input.success)
  throw new Error("Revisa el espacio, el correo y la contraseña.");
const { salt, verifier } = await makeVerifier(input.data.password);
const db = database();
try {
  const result = await db.query(
    `
 WITH account AS (
 INSERT INTO vokai_owner(owner_id,email,salt,verifier) VALUES($1,$2,$3,$4)
 ON CONFLICT(singleton) DO UPDATE SET salt=excluded.salt,verifier=excluded.verifier,attempts=0
 WHERE vokai_owner.owner_id=excluded.owner_id AND vokai_owner.email=excluded.email
 RETURNING owner_id
 ), revoked AS (DELETE FROM vokai_session WHERE owner_id IN (SELECT owner_id FROM account))
 SELECT owner_id FROM account`,
    [owner.data, input.data.email, salt, verifier],
  );
  if (!result.rowCount) throw new Error("Ya existe otro propietario.");
  console.log("Acceso privado configurado.");
} finally {
  await db.end();
}
