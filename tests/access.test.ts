import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import {
  makeVerifier,
  signIn,
  sessionOwner,
  revoke,
  trustedWrite,
} from "../src/modules/access/server.ts";

test("only the provisioned owner can open a revocable private session", async (t) => {
  const db = new PGlite();
  Object.assign(globalThis, { vokaiPool: db });
  const url = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "in-memory";
  t.after(async () => {
    Reflect.deleteProperty(globalThis, "vokaiPool");
    if (url === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = url;
    await db.close();
  });
  await db.exec(
    await readFile(
      new URL("../db/021_personal_access.sql", import.meta.url),
      "utf8",
    ),
  );
  const password = randomBytes(16).toString("hex");
  const owner = randomUUID();
  const email = "owner@example.org";
  const { salt, verifier } = await makeVerifier(password);
  await db.query(
    "insert into vokai_owner(owner_id,email,salt,verifier) values ($1,$2,$3,$4)",
    [owner, email, salt, verifier],
  );
  assert.equal(await sessionOwner(owner), undefined);
  assert.equal(await signIn({ email, password: randomUUID() }), undefined);
  assert.equal(
    await signIn({ email: "other@example.org", password }),
    undefined,
  );
  const token = await signIn({ email: email.toUpperCase(), password });
  assert.ok(token && token !== "limited");
  assert.equal(await sessionOwner(token), owner);
  assert.equal(await sessionOwner("f".repeat(64)), undefined);
  await db.exec(
    "update vokai_session set expires_at=now()-interval '1 second'",
  );
  assert.equal(await sessionOwner(token), undefined);
  const next = await signIn({ email, password });
  assert.ok(next);
  await revoke(next);
  assert.equal(await sessionOwner(next), undefined);
  await db.exec("update vokai_owner set attempts=5");
  assert.equal(await signIn({ email, password }), "limited");
});
test("foreign form submissions cannot create sessions", () => {
  assert.equal(
    trustedWrite(
      new Request("https://example.org", {
        headers: {
          host: "example.org",
          origin: "https://external.example.org",
        },
      }),
    ),
    false,
  );
});
