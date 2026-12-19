import {
  classifyMediaError,
  isCardMediaDue,
  mediaBackoffMs,
  mergeAudioClips,
  sanitizeMediaError,
  type DeckInput,
  type StudyCard,
} from "../../domain/decks.ts";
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
  now,
  mediaMaxAttempts,
}: MediaBatch & {
  input: Pick<DeckInput, "voice" | "speed">;
  accent: ReturnType<typeof speechLocale>;
  reportAudio: () => Promise<void>;
}) {
  const eligible = pending.filter((card) => isCardMediaDue(card, "audio", now));
  if (!hooks?.skipAudio && eligible.length) await reportAudio();
  // Stage: Kokoro contextual audio for this batch
  for (const card of eligible) {
    signal.throwIfAborted();
    if (hooks?.skipAudio) {
      card.audioStatus = "unavailable";
      card.mediaCheckpoint = {
        image: card.mediaCheckpoint?.image ?? false,
        ...card.mediaCheckpoint,
        audio: true,
        audioRecovery: { state: "omitted", attempts: 0 },
      };
      await markResource(card, "audio");
      continue;
    }

    const audioStart = performance.now();
    mediaWork.audio = card.id;
    const prevRecovery = card.mediaCheckpoint?.audioRecovery;
    const maxAttempts = prevRecovery?.maxAttempts ?? mediaMaxAttempts;
    const prevAttempts = prevRecovery?.attempts ?? 0;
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
    let audio: NonNullable<StudyCard["audio"]> = mergeAudioClips(card.audio);
    let lastError: unknown;
    let lastErrorKind: "temporary" | "permanent" | undefined;
    for (const utterance of utterances) {
      signal.throwIfAborted();
      if (
        audio.some(
          (clip) =>
            clip.role === utterance.role &&
            (clip.exampleIndex ?? 0) === (utterance.exampleIndex ?? 0),
        )
      )
        continue;
      let key: string | undefined;
      try {
        key = await (hooks?.renderAudio ?? renderSpeech)(
          utterance.text,
          {
            voice: input.voice,
            speed: input.speed,
            onTiming({ cacheHit, ...stages }) {
              if (cacheHit)
                metrics.audioCached = (metrics.audioCached ?? 0) + 1;
              for (const stage of Object.keys(stages) as Array<
                keyof typeof stages
              >)
                metrics.audioStages![stage] += Math.round(stages[stage]);
            },
          },
          signal,
          speechContext,
        );
      } catch (error) {
        signal.throwIfAborted();
        lastError = error;
        lastErrorKind = classifyMediaError(error);
        if (lastErrorKind === "permanent") break;
        continue;
      }
      if (key) {
        audio = mergeAudioClips(audio, [
          {
            role: utterance.role,
            exampleIndex: utterance.exampleIndex,
            assetKey: key,
            locale: accent,
            voice: input.voice,
            speed: input.speed,
            provider: "kokoro",
          },
        ]);
        metrics.audiosGenerated += 1;
      }
    }
    card.audio = audio;
    if (audio.length) metrics.timeToFirstAudioMs ??= elapsed();
    card.audioStatus =
      audio.length >= 3 ? "ready" : audio.length ? "partial" : "unavailable";
    if (audio.length >= 3) {
      card.mediaCheckpoint = {
        image: card.mediaCheckpoint?.image ?? false,
        ...card.mediaCheckpoint,
        audio: true,
        audioRecovery: { state: "available", attempts: prevAttempts },
      };
    } else {
      const attempts = prevAttempts + 1;
      const kind = lastErrorKind ?? "temporary";
      const message = sanitizeMediaError(
        lastError,
        "No se pudo sintetizar el audio del recurso.",
      );
      if (kind === "permanent") {
        card.mediaCheckpoint = {
          image: card.mediaCheckpoint?.image ?? false,
          ...card.mediaCheckpoint,
          audio: true,
          audioRecovery: {
            state: "permanent_failure",
            attempts,
            maxAttempts,
            lastErrorKind: "permanent",
            lastError: message,
          },
        };
      } else if (attempts >= maxAttempts) {
        card.mediaCheckpoint = {
          image: card.mediaCheckpoint?.image ?? false,
          ...card.mediaCheckpoint,
          audio: true,
          audioRecovery: {
            state: "exhausted",
            attempts,
            maxAttempts,
            lastErrorKind: "temporary",
            lastError: message,
          },
        };
      } else {
        card.mediaCheckpoint = {
          image: card.mediaCheckpoint?.image ?? false,
          ...card.mediaCheckpoint,
          audio: false,
          audioRecovery: {
            state: audio.length > 0 ? "partial" : "retryable_failure",
            attempts,
            maxAttempts,
            nextRetryAt: new Date(now + mediaBackoffMs(attempts)).toISOString(),
            lastErrorKind: "temporary",
            lastError: message,
          },
        };
      }
    }
    metrics.audioMs =
      (metrics.audioMs ?? 0) + Math.round(performance.now() - audioStart);
    await markResource(card, "audio");
  }
}
