import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout } from "node:timers/promises";
import type { DeckDetail } from "../src/domain/decks.ts";

const origin = process.argv[2] || "http://127.0.0.1:3172";
const endpoint = `${origin}/api/decks`;

const chapterText = [
  "Chapter 4: The Watchtower Vault.",
  "Mara hesitated at the threshold, peering through the cracked brass telescope toward the distant ridge.",
  "A cold wind rattled the iron shutters as she whispered a warning to her companion.",
  "She felt overwhelmed by the silence inside the vault, where dusty shelves held an ancient record of every traveler who had crossed the pass.",
  "With a steady hand, she drew her sword from its leather scabbard and stepped close to the heavy stone gate.",
  "Years ago, her brother had read those same markings before he chose to live beyond the frontier.",
  "They had to struggle against the rusted latch together, refusing to give up even as shadows began to sneak across the flagstones.",
  "At last the hinges groaned open, revealing a silver lantern and a sealed metal present left beside a faded map.",
].join(" ");

const first = await fetch(endpoint);
assert.equal(first.status, 200);
const cookie = first.headers.getSetCookie()[0]?.split(";")[0];
assert.ok(cookie, "Missing workspace cookie");
const headers = { Cookie: cookie, "Content-Type": "application/json" };

const started = performance.now();
const created = await fetch(endpoint, {
  method: "POST",
  headers,
  body: JSON.stringify({
    title: "Capítulo 4 · La bóveda de la atalaya",
    requestId: randomUUID(),
    level: "B1",
    maxCards: 12,
    voice: "af_heart",
    speed: 1,
    source: { kind: "text", text: chapterText },
  }),
});
assert.equal(created.status, 202);
const { id } = (await created.json()) as { id: string };
const deckUrl = `${endpoint}/${id}`;

let deck: DeckDetail | undefined;
let firstCardSeenAtMs: number | undefined;
const stageTransitions: Array<{ stage: string; cards: number; atMs: number }> =
  [];
let lastStage = "";
let lastCardsCount = 0;

for (let attempt = 0; attempt < 720; attempt++) {
  const response = await fetch(deckUrl, { headers });
  assert.equal(response.status, 200);
  deck = (await response.json()) as DeckDetail;
  const elapsed = Math.round(performance.now() - started);

  if (deck.cards.length > 0 && firstCardSeenAtMs === undefined) {
    firstCardSeenAtMs = elapsed;
  }
  if (deck.stage !== lastStage || deck.cards.length !== lastCardsCount) {
    stageTransitions.push({
      stage: deck.stage,
      cards: deck.cards.length,
      atMs: elapsed,
    });
    lastStage = deck.stage;
    lastCardsCount = deck.cards.length;
  }
  assert.notEqual(deck.stage, "error", deck.error ?? "Generation failed");
  if (deck.stage === "completed") break;
  await setTimeout(1500);
}

assert.equal(deck?.stage, "completed");
assert.ok(
  deck.cards.length >= 10 && deck.cards.length <= 12,
  `Expected 10-12 cards, got ${deck.cards.length}`,
);

let audioFilesVerified = 0;
let imagesVerified = 0;
for (const card of deck.cards) {
  assert.ok(
    chapterText.includes(card.evidence.text),
    `Missing quote for ${card.lemma}`,
  );
  assert.ok(card.translation.trim().length > 0);
  assert.ok(card.examples[0]?.text && card.examples[0]?.translation);
  assert.ok(card.phonetics?.ipa, `Missing IPA for ${card.lemma}`);

  for (const clip of card.audio ?? []) {
    const res = await fetch(`${deckUrl}/media/${clip.assetKey}`, { headers });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "audio/wav");
    const buf = Buffer.from(await res.arrayBuffer());
    assert.equal(buf.subarray(0, 4).toString(), "RIFF");
    audioFilesVerified++;
  }

  if (card.imageStatus === "attached" && card.image?.assetKey) {
    const res = await fetch(`${deckUrl}/media/${card.image.assetKey}`, {
      headers,
    });
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type") ?? "", /^image\//);
    imagesVerified++;
  }
}

// Verify review persistence + idempotent replay on card 0
const card0 = deck.cards[0];
const eventId = randomUUID();
const reviewBody = JSON.stringify({
  action: "review",
  cardId: card0.id,
  eventId,
  rating: "good",
});
const r1 = await fetch(deckUrl, { method: "PATCH", headers, body: reviewBody });
assert.equal(r1.status, 200);
const r2 = await fetch(deckUrl, { method: "PATCH", headers, body: reviewBody });
assert.equal(r2.status, 200);
assert.deepEqual(await r1.json(), await r2.json());

const summary = {
  deckId: deck.id,
  cardsGenerated: deck.cards.length,
  audioFilesVerified,
  imagesVerified,
  firstCardSeenAtMs,
  totalElapsedMs: Math.round(performance.now() - started),
  metrics: deck.progress.metrics,
  stageTransitions,
  cards: deck.cards.map((c) => ({
    lemma: c.lemma,
    originalForm: c.originalForm,
    pos: c.partOfSpeech,
    translation: c.translation,
    ipa: c.phonetics?.ipa,
    phoneticsOrigin: c.phonetics?.origin,
    spanishApprox: c.phonetics?.spanishApprox,
    audioCount: c.audio?.length ?? 0,
    imageStatus: c.imageStatus,
    imageTitle: c.image?.title,
    imageLicense: c.image?.license,
    example: c.examples[0],
  })),
};

console.log(JSON.stringify(summary, null, 2));
