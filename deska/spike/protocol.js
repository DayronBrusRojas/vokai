const storageKey = "current-deck-spike";

function applyDeck(state, input) {
  if (
    state?.requestId !== input.requestId ||
    !input.cards.length ||
    input.cards.length > 3
  ) {
    return { result: { ok: false, error: "invalid" } };
  }

  for (const card of input.cards) {
    if (
      !Object.values(card).every(
        (value) => typeof value === "string" && value.trim(),
      ) ||
      !state.text.includes(card.sentence) ||
      !card.sentence.includes(card.originalForm)
    ) {
      return { result: { ok: false, error: "invalid" } };
    }
  }

  if (state.cards) {
    const same = JSON.stringify(state.cards) === JSON.stringify(input.cards);
    return { result: same ? { ok: true } : { ok: false, error: "conflict" } };
  }
  return { result: { ok: true }, next: { ...state, cards: input.cards } };
}

export function connectPanel(host, render) {
  let writes = Promise.resolve();
  const serialize = (run) => {
    const operation = writes.then(run);
    writes = operation.catch(() => {});
    return operation;
  };

  host.on("agent.action", async ({ callId, action, input }) => {
    const result = await serialize(async () => {
      if (action !== "submit_deck") return { ok: false, error: "not_found" };
      const state = await host.storage.get(storageKey);
      const { result, next } = applyDeck(state, input);
      if (next) {
        await host.storage.set(storageKey, next);
        render(next);
      }
      return result;
    }).catch(() => ({ ok: false, error: "failed" }));
    await host.agent.respond(callId, result);
  });
  host.on("storage", ({ key }) => {
    if (key === storageKey)
      void host.storage
        .get(storageKey)
        .then(render)
        .catch(() => {});
  });
  const ready = host
    .ready()
    .then(() => host.storage.get(storageKey))
    .then(render);

  return {
    ready,
    offer: (value) =>
      serialize(async () => {
        await ready;
        const text = value.trim();
        if (text.length < 20 || text.length > 6500)
          throw new Error("Invalid source size");
        const state = { requestId: crypto.randomUUID(), text };
        const payload = JSON.stringify({
          version: 1,
          requestId: state.requestId,
          target: "en",
          native: "es",
          level: "B1",
          maxCards: 3,
          source: { kind: "text", text },
        });
        if (payload.length > 7800) throw new Error("Offer exceeds size limit");
        await host.storage.set(storageKey, state);
        const offered = await host.agent.offer({ text: payload });
        if (!offered) throw new Error("Offer was not accepted");
        render(state);
      }),
  };
}
