type ClipResult = "ended" | "missing" | "cancelled" | "blocked";

function playClip(audio: HTMLAudioElement, rate: number, signal: AbortSignal) {
  return new Promise<ClipResult>((resolve) => {
    function finish(result: ClipResult) {
      audio.removeEventListener("ended", ended);
      audio.removeEventListener("error", missing);
      signal.removeEventListener("abort", cancel);
      resolve(result);
    }
    const ended = () => finish("ended");
    const missing = () => finish("missing");
    const cancel = () => {
      audio.pause();
      finish("cancelled");
    };
    if (signal.aborted) return cancel();
    audio.addEventListener("ended", ended);
    audio.addEventListener("error", missing);
    signal.addEventListener("abort", cancel, { once: true });
    try {
      audio.playbackRate = rate;
      audio.currentTime = 0;
      void audio.play().catch((error: unknown) => {
        finish(
          error instanceof DOMException && error.name === "NotAllowedError"
            ? "blocked"
            : "missing",
        );
      });
    } catch {
      missing();
    }
  });
}

function spacing(milliseconds: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    function done() {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    }
    const timer = setTimeout(done, milliseconds);
    signal.addEventListener("abort", done, { once: true });
    if (signal.aborted) done();
  });
}

export async function playStudyAudio(
  clips: readonly HTMLAudioElement[],
  {
    rate,
    pauseMs,
    signal,
  }: { rate: number; pauseMs: number; signal: AbortSignal },
) {
  for (const [index, clip] of clips.entries()) {
    if (signal.aborted) return "cancelled";
    const outcome = await playClip(clip, rate, signal);
    if (outcome === "blocked" || outcome === "cancelled") return outcome;
    if (outcome === "ended" && index < clips.length - 1)
      await spacing(pauseMs, signal);
  }
  return signal.aborted ? "cancelled" : "finished";
}
