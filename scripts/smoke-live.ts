import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout } from "node:timers/promises";
import type { DeckDetail } from "../src/domain/decks.ts";
import { sharesVisualSubject } from "../src/domain/visuals.ts";

const origin = process.argv[2] || "http://127.0.0.1:3000";
const endpoint = origin + "/api/decks";
const first = await fetch(endpoint);
assert.equal(first.status, 200);
const cookie = first.headers.getSetCookie()[0]?.split(";")[0];
assert.ok(cookie);
const headers = { Cookie: cookie, "Content-Type": "application/json" };
const passage =
  "The telescope is in the room. We used the telescope to see the moon.";
const started = performance.now();
const received = await fetch(endpoint, {
  headers,
  method: "POST",
  body: JSON.stringify({
    title: "Prueba de integración Vokai",
    requestId: randomUUID(),
    level: "B1",
    maxCards: 1,
    source: { kind: "text", text: passage },
  }),
});
assert.equal(received.status, 202);
const { id } = await received.json();
const deckEndpoint = endpoint + "/" + id;
let deck: DeckDetail | undefined;
for (let attempt = 0; attempt < 195; attempt++) {
  const response = await fetch(deckEndpoint, { headers });
  assert.equal(response.status, 200);
  deck = (await response.json()) as DeckDetail;
  assert.notEqual(deck.stage, "error", deck.error ?? undefined);
  if (deck.stage === "completed") break;
  await setTimeout(1500);
}
assert.equal(deck?.stage, "completed");
const [card] = deck.cards;
assert.ok(passage.includes(card.evidence.text));
assert.ok(card.examples[0].translation);
assert.equal(card.audio?.length, 3);
for (const clip of card.audio) {
  const reply = await fetch(deckEndpoint + "/media/" + clip.assetKey, {
    headers,
  });
  assert.equal(reply.status, 200);
  assert.equal(reply.headers.get("content-type"), "audio/wav");
  assert.equal(
    Buffer.from(await reply.arrayBuffer())
      .subarray(0, 4)
      .toString(),
    "RIFF",
  );
}
if (card.imageStatus === "attached") {
  assert.ok(card.image?.assetKey);
  assert.ok(card.image.license && card.image.creator);
  assert.ok(sharesVisualSubject(card.lemma, card.image.title));
  const image = await fetch(deckEndpoint + "/media/" + card.image.assetKey, {
    headers,
  });
  assert.equal(image.status, 200);
  assert.match(image.headers.get("content-type") ?? "", /^image\//);
}
assert.equal((await fetch(deckEndpoint)).status, 404);
const eventId = randomUUID();
const review = JSON.stringify({
  action: "review",
  cardId: card.id,
  eventId,
  rating: "good",
});
const reviewed = await fetch(deckEndpoint, {
  method: "PATCH",
  headers,
  body: review,
});
assert.equal(reviewed.status, 200);
const second = await fetch(deckEndpoint, {
  method: "PATCH",
  headers,
  body: review,
});
assert.equal(second.status, 200);
assert.deepEqual(await reviewed.json(), await second.json());
const reloaded = (await (
  await fetch(deckEndpoint, { headers })
).json()) as DeckDetail;
assert.equal(reloaded.due, 0);
console.log(
  JSON.stringify({
    cards: deck.total,
    audio: card.audio.length,
    image: card.imageStatus,
    reviewPersisted: true,
    replayIdempotent: true,
    ms: Math.round(performance.now() - started),
  }),
);
