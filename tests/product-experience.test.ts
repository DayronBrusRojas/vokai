import test from "node:test";
import assert from "node:assert/strict";
import { playStudyAudio } from "../app/components/study/study-audio.ts";
import {
  cardMatchesReadingSense,
  contextualSenseKey,
  readingCitation,
} from "../src/domain/reading.ts";

class Clip extends EventTarget {
  playbackRate = 1;
  currentTime = 0;
  plays = 0;
  paused = false;
  readonly unavailable: boolean;
  constructor(unavailable = false) {
    super();
    this.unavailable = unavailable;
  }
  async play() {
    this.plays++;
    this.paused = false;
    if (this.unavailable)
      throw new DOMException("Missing clip", "NotSupportedError");
  }
  pause() {
    this.paused = true;
  }
  get audio() {
    return this as unknown as HTMLAudioElement;
  }
}

test("study audio runs in order after the real end of each playable clip", async ({
  mock,
}) => {
  mock.timers.enable({ apis: ["setTimeout"] });
  const word = new Clip();
  const original = new Clip();
  const example = new Clip();
  const controller = new AbortController();
  const finished = playStudyAudio([word.audio, original.audio, example.audio], {
    rate: 0.8,
    pauseMs: 8,
    signal: controller.signal,
  });
  assert.equal(word.plays, 1);
  assert.equal(word.playbackRate, 0.8);
  assert.equal(original.plays, 0);
  word.dispatchEvent(new Event("ended"));
  await Promise.resolve();
  mock.timers.tick(7);
  assert.equal(original.plays, 0);
  mock.timers.tick(1);
  await Promise.resolve();
  assert.equal(original.plays, 1);
  assert.equal(example.plays, 0);
  original.dispatchEvent(new Event("ended"));
  await Promise.resolve();
  mock.timers.tick(8);
  await Promise.resolve();
  assert.equal(example.plays, 1);
  example.dispatchEvent(new Event("ended"));
  assert.equal(await finished, "finished");
});

test("missing audio is skipped and changing cards cancels the remaining sequence", async () => {
  const word = new Clip(true);
  const original = new Clip();
  const example = new Clip();
  const controller = new AbortController();
  const finished = playStudyAudio([word.audio, original.audio, example.audio], {
    rate: 1,
    pauseMs: 400,
    signal: controller.signal,
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(original.plays, 1);
  controller.abort();
  assert.equal(await finished, "cancelled");
  assert.equal(original.paused, true);
  assert.equal(example.plays, 0);
});

test("browser autoplay denial is reported before any following clip starts", async () => {
  const original = new Clip();
  const blocked = new Clip();
  blocked.play = async () => {
    throw new DOMException("Autoplay", "NotAllowedError");
  };
  const result = await playStudyAudio([blocked.audio, original.audio], {
    rate: 1,
    pauseMs: 400,
    signal: new AbortController().signal,
  });
  assert.equal(result, "blocked");
  assert.equal(original.plays, 0);
});

test("reader membership follows the original sense after an edit and separates polysemy and grammar", () => {
  const price = {
    lemma: "charge",
    partOfSpeech: "verb" as const,
    gloss: "Ask for a price",
    meaning: "cobrar",
    translation: "Cobraron por el té.",
    otherMeanings: [],
  };
  const battery = {
    ...price,
    gloss: "Restore energy to a battery",
    meaning: "cargar",
  };
  const fee = { ...price, partOfSpeech: "noun" as const };
  const coordinates = {
    readingId: "one",
    chapter: 0,
    paragraph: 0,
    offset: 10,
  };
  const card = {
    ...price,
    translation: "pedir un pago",
    readingReference: {
      ...coordinates,
      id: "one",
      senseKey: contextualSenseKey(price),
    },
  };
  assert(
    cardMatchesReadingSense(card, {
      ...coordinates,
      offset: 31,
      resolution: price,
      senseKey: contextualSenseKey(price),
    }),
  );
  assert(
    !cardMatchesReadingSense(card, {
      ...coordinates,
      resolution: battery,
      senseKey: contextualSenseKey(battery),
    }),
  );
  assert(
    !cardMatchesReadingSense(card, {
      ...coordinates,
      resolution: fee,
      senseKey: contextualSenseKey(fee),
    }),
  );
  assert.equal(
    contextualSenseKey({ ...price, meaning: "pedir un pago" } as typeof price),
    contextualSenseKey(price),
  );
  assert.equal(
    readingCitation("They charged a fee for tea.", 5, 12)?.form,
    "charged",
  );
});
