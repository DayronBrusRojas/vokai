import assert from "node:assert/strict";
import test from "node:test";
import { connectPanel } from "../deska/spike/protocol.js";

test("panel protocol accepts the matching offer and rejects changed evidence", async () => {
  let state: unknown;
  let message = "";
  const responses: unknown[] = [];
  const handlers = new Map<string, (event: unknown) => Promise<void>>();
  const host = {
    on(name: string, handle: (event: unknown) => Promise<void>) {
      handlers.set(name, handle);
    },
    storage: {
      async get() {
        return state;
      },
      async set(_key: string, value: unknown) {
        state = value;
      },
    },
    async ready() {},
    agent: {
      async offer({ text }: { text: string }) {
        message = text;
        return true;
      },
      async respond(_id: string, response: unknown) {
        responses.push(response);
      },
    },
  };
  const panel = connectPanel(host, () => {});
  const sentence = "Mara drew her sword as the gate swung open.";
  await panel.offer(sentence);
  const { requestId } = JSON.parse(message);
  const card = {
    lemma: "draw",
    originalForm: "drew",
    sense: "to unsheathe",
    sentence,
    translation: "desenvainar",
  };
  const receive = handlers.get("agent.action")!;
  await receive({
    callId: "fake-1",
    action: "submit_deck",
    input: { requestId, cards: [{ ...card, sentence: "She drew a map." }] },
  });
  await receive({
    callId: "fake-2",
    action: "submit_deck",
    input: { requestId, cards: [card] },
  });
  await receive({
    callId: "fake-3",
    action: "submit_deck",
    input: { requestId, cards: [card] },
  });
  assert.deepEqual(responses, [
    { ok: false, error: "invalid" },
    { ok: true },
    { ok: true },
  ]);
  assert.deepEqual(state, { requestId, text: sentence, cards: [card] });
});
