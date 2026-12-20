import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, readFile, readdir, writeFile, rm } from "node:fs/promises";
import { once } from "node:events";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { Pool } from "pg";
import { preferenceChange } from "../src/modules/preferences/policy.ts";
import {
  changePreferences,
  preferencesFor,
} from "../src/modules/preferences/server.ts";
import {
  claimJob,
  enqueue,
  saveGenerationPlan,
  touchJob,
  checkpointCardMedia,
  finishJob,
  getDeck,
} from "../src/storage/decks.ts";
import { generateDeck } from "../src/workflow/generate.ts";
import { lanternInput, lanternReplay } from "./demo/lantern.ts";

// Let the OS skip occupied ports and Windows excluded TCP ranges.
async function loopbackPort() {
  const probe = createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const address = probe.address();
  await new Promise<void>((resolve, reject) =>
    probe.close((error) => (error ? reject(error) : resolve())),
  );
  assert.ok(address && typeof address !== "string");
  return address.port;
}

const port = await loopbackPort();
const root = await mkdtemp(join(tmpdir(), "vokai-pg-"));
const cluster = join(root, "cluster"),
  password = randomBytes(32).toString("hex");
const pg = (name: string, ...args: string[]) =>
  execFileSync(
    process.env.PG_BIN ? join(process.env.PG_BIN, name) : name,
    args,
    { stdio: "ignore", windowsHide: true },
  );
const options = {
  host: "127.0.0.1",
  port,
  database: "postgres",
  user: "vokai_test",
  password,
  statement_timeout: 5000,
};
let started = false;
const pool = new Pool(options);
try {
  const pwfile = join(root, "password");
  await writeFile(pwfile, password, { mode: 0o600 });
  pg(
    "initdb",
    "-D",
    cluster,
    "--no-locale",
    "-E",
    "UTF8",
    "-U",
    options.user,
    "--auth=scram-sha-256",
    "--pwfile=" + pwfile,
  );
  await rm(pwfile);
  pg(
    "pg_ctl",
    "start",
    "-w",
    "-D",
    cluster,
    "-l",
    join(root, "postgres.log"),
    "-o",
    "-h 127.0.0.1 -p " +
      port +
      (process.platform === "win32" ? "" : " -c unix_socket_directories=''"),
  );
  started = true;
  assert.equal(
    resolve((await pool.query("show data_directory")).rows[0].data_directory),
    resolve(cluster),
  );
  process.env.DATABASE_URL = "isolated-native-test";
  Object.assign(globalThis, { vokaiPool: pool });
  const files = (await readdir("db")).filter((f) => f.endsWith(".sql")).sort();
  assert.equal(files.length, 28);
  // Exercise both a clean installation and a populated upgrade on native PostgreSQL.
  const legacyOwner = randomUUID();
  const upgrade = await pool.connect();
  try {
    await upgrade.query("CREATE SCHEMA upgrade_fixture");
    await upgrade.query("SET search_path TO upgrade_fixture,public");
    for (const file of files) {
      if (file.startsWith("027_")) {
        await upgrade.query(
          `INSERT INTO vokai_agent_pilot (provider,owner_id,name,attached,verified,primary_agent,reasoning_mode)
          VALUES ('codex',$1,'Upgrade fixture',true,true,true,'balanced')`,
          [legacyOwner],
        );
      }
      await upgrade.query(await readFile(join("db", file), "utf8"));
    }
    const upgraded = await upgrade.query(
      "SELECT profile_ref,verified,reasoning_mode FROM vokai_agent_pilot WHERE owner_id=$1",
      [legacyOwner],
    );
    assert.deepEqual(upgraded.rows, [
      { profile_ref: "codex", verified: true, reasoning_mode: "balanced" },
    ]);
  } finally {
    await upgrade.query("RESET search_path");
    upgrade.release();
  }
  for (const file of files)
    await pool.query(await readFile(join("db", file), "utf8"));
  const owner = randomUUID(),
    first = lanternInput(),
    second = lanternInput();
  const write = (changes: Parameters<typeof preferenceChange>[3]) =>
    changePreferences(owner, preferenceChange(owner, [], "global", changes));
  // These requests all start with the same empty snapshot, on separate connections.
  const results = await Promise.all([
    write({ voice: "bf_emma" }),
    write({ playbackRate: 1.2 }),
    write({ voice: "bm_george" }),
  ]);
  assert.equal(results[1].status, 200);
  assert.deepEqual([results[0].status, results[2].status].sort(), [200, 409]);
  const saved = await preferencesFor(owner);
  assert.equal(saved.playbackRate, 1.2);
  assert.equal(
    saved.voice,
    results[0].status === 200 ? "bf_emma" : "bm_george",
  );

  await enqueue(owner, first);
  await enqueue(randomUUID(), second);
  const lock = await pool.connect();
  try {
    await lock.query("BEGIN");
    await lock.query("SELECT id FROM vokai_deck WHERE id=$1 FOR UPDATE", [
      first.requestId,
    ]);
    const [a, b] = await Promise.all([claimJob(), claimJob()]);
    assert.deepEqual(
      [a, b].flatMap((job) => (job ? [job.id] : [])),
      [second.requestId],
    );
  } finally {
    await lock.query("ROLLBACK");
    lock.release();
  }
  const old = await claimJob();
  assert.equal(old?.id, first.requestId);
  assert.ok(old);
  const result = await generateDeck(
    first,
    (...args) => touchJob(old, ...args),
    new AbortController().signal,
    {
      languageModel: lanternReplay(),
      skipAudio: true,
      searches: [],
      savePlan: (plan) => saveGenerationPlan(old, plan),
    },
  );
  await pool.query(
    "UPDATE vokai_deck SET lease_until=now()-interval '1 second', cards=jsonb_set(cards,'{0,translation}',to_jsonb('edición'::text)) WHERE id=$1",
    [old.id],
  );
  const resumed = await claimJob();
  assert.ok(resumed?.plan);
  assert.equal(resumed.id, old.id);
  assert.notEqual(resumed.token, old.token);
  await assert.rejects(touchJob(old, "saving"), /lease expired/i);
  const [card] = result.cards;
  await assert.rejects(
    checkpointCardMedia(old, "audio", { done: 1, total: 1 }, card),
    /lease expired/i,
  );
  await checkpointCardMedia(resumed, "audio", { done: 1, total: 1 }, card);
  assert.equal(
    (await getDeck(owner, resumed.id))?.cards[0].translation,
    "edición",
  );
  await finishJob(resumed, { ...result, cards: resumed.existingCards });
  assert.equal((await getDeck(owner, resumed.id))?.stage, "completed");
  const appendInput = lanternInput();
  await enqueue(owner, appendInput, first.requestId);
  const append = await claimJob();
  assert.ok(append);
  assert.ok(card.mediaCheckpoint);
  const pendingCard = {
    ...card,
    id: randomUUID(),
    senseId: "test-append",
    mediaCheckpoint: {
      ...card.mediaCheckpoint,
      audio: false,
      audioRecovery: {
        state: "partial" as const,
        attempts: 1,
        maxAttempts: 3,
        nextRetryAt: new Date(Date.now() + 60_000).toISOString(),
      },
    },
  };
  await saveGenerationPlan(append, resumed.plan);
  await finishJob(append, { ...result, cards: [pendingCard] });
  assert.equal(await claimJob(), undefined);
  assert.equal((await getDeck(owner, first.requestId))?.cards.length, 1);
  await pool.query(
    "UPDATE vokai_deck SET lease_until=now()-interval '1 second' WHERE id=$1",
    [append.id],
  );
  const retry = await claimJob();
  assert.equal(retry?.id, append.id);
  assert.ok(retry);
  await finishJob(retry, {
    ...result,
    cards: [{ ...card, id: pendingCard.id, senseId: pendingCard.senseId }],
  });
  assert.equal((await getDeck(owner, first.requestId))?.cards.length, 2);
  console.log(
    `${files.length} migrations; concurrent preference patches and claims; SKIP LOCKED; expired lease; resumed plan; fenced checkpoints; preserved edit.`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  console.error(
    await readFile(join(root, "postgres.log"), "utf8").catch(() => ""),
  );
  process.exitCode = 1;
} finally {
  await pool.end();
  if (started) pg("pg_ctl", "stop", "-w", "-D", cluster, "-m", "fast");
  if (dirname(resolve(root)) === resolve(tmpdir()))
    await rm(root, { recursive: true, force: true });
}
