import type { DeckInput, StudyCard } from "../../domain/decks.ts";
import { renderSpeech, type speechLocale } from "../../providers/kokoro.ts";
import type { MediaBatch } from "./contracts.ts";

export async function completeAudio({
  pending,
  hooks,
  signal,
  metrics,
  mediaWork,
  elapsed,
  markResource,
  input,
  accent,
  reportAudio,
}: MediaBatch & {
  input: Pick<DeckInput, "voice" | "speed">;
  accent: ReturnType<typeof speechLocale>;
  reportAudio: () => Promise<void>;
}) {
  if (!hooks?.skipAudio && pending.some((card) => !card.mediaCheckpoint?.audio))
    await reportAudio();
  // Stage: Kokoro contextual audio for this batch
  for (const card of pending) {
    if (card.mediaCheckpoint?.audio) continue;
    signal.throwIfAborted();
    if (hooks?.skipAudio) {
      card.audioStatus = "unavailable";
      await markResource(card, "audio");
      continue;
    }

    const audioStart = performance.now();
    mediaWork.audio = card.id;
    const speechContext = {
      targetWord: card.originalForm,
      kokoroIpa: card.phonetics?.kokoroIpa,
      partOfSpeech: card.partOfSpeech,
      gloss: card.gloss,
      sourceSentence: card.evidence.text,
    };
    const utterances = [
      { role: "word" as const, text: card.originalForm },
      { role: "source" as const, text: card.evidence.text },
      {
        role: "example" as const,
        text: card.examples[0].text,
        exampleIndex: 0,
      },
    ];
    const audio: NonNullable<StudyCard["audio"]> = [...(card.audio ?? [])];
    for (const utterance of utterances) {
      signal.throwIfAborted();
      if (
        audio.some(
          (clip) =>
            clip.role === utterance.role &&
            clip.exampleIndex === utterance.exampleIndex,
        )
      )
        continue;
      const key = await (hooks?.renderAudio ?? renderSpeech)(
        utterance.text,
        {
          voice: input.voice,
          speed: input.speed,
          onTiming({ cacheHit, ...stages }) {
            if (cacheHit) metrics.audioCached = (metrics.audioCached ?? 0) + 1;
            for (const stage of Object.keys(stages) as Array<
              keyof typeof stages
            >)
              metrics.audioStages![stage] += Math.round(stages[stage]);
          },
        },
        signal,
        speechContext,
      ).catch(() => undefined);
      if (key) {
        audio.push({
          role: utterance.role,
          exampleIndex: utterance.exampleIndex,
          assetKey: key,
          locale: accent,
          voice: input.voice,
          speed: input.speed,
          provider: "kokoro",
        });
        metrics.audiosGenerated += 1;
      }
    }
    card.audio = audio;
    if (audio.length) metrics.timeToFirstAudioMs ??= elapsed();
    card.audioStatus =
      audio.length === 3 ? "ready" : audio.length ? "partial" : "unavailable";
    metrics.audioMs =
      (metrics.audioMs ?? 0) + Math.round(performance.now() - audioStart);
    await markResource(card, "audio");
  }
}
