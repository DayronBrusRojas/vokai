// 44-byte WAV header with no samples: enough for the browser to accept play().
const SILENCE =
  "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=";

/**
 * Starts the element inside the tap that requested audio. iPad browsers
 * and some Android tablets only allow later `play()` calls on an element
 * that already played during a user gesture; the real clip arrives after
 * a network wait that would otherwise lose that permission.
 */
export function unlockAudio(element: HTMLAudioElement) {
  if (element.dataset.unlocked) return;
  element.dataset.unlocked = "true";
  element.src = SILENCE;
  void element.play().catch(() => {
    delete element.dataset.unlocked;
  });
}
