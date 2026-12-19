import { deckFields, fields } from "../schemas/preferences.schema.ts";
import type { Settings } from "../policy.ts";

function object(raw: string | null) {
  try {
    const value: unknown = JSON.parse(raw ?? "{}");
    if (value && typeof value === "object" && !Array.isArray(value))
      return value as Record<string, unknown>;
  } catch {
    /* Keep the original data intact. */
  }
  return {};
}
export function legacySettings(
  get: (key: string) => string | null,
  deckId?: string,
) {
  const audio = object(get("vokai-audio"));
  const player = object(get("vokai-audiobook-settings"));
  const source: Record<string, unknown> = deckId
    ? {
        ...object(get("vokai-study-prefs:" + deckId)),
        ...object(get("vokai-deck-options:" + deckId)),
      }
    : {
        voice: audio.voice,
        playbackRate: audio.rate,
        audioPauseMs: audio.pauseMs,
        autoAudio: audio.auto,
        autoFront: audio.autoFront,
        autoWord: audio.autoWord,
        autoSource: audio.autoSource,
        autoExample: audio.autoExample,
        engine: get("vokai-context-engine"),
        voiceEs: player.voiceEs,
        lang: player.lang,
        speed: player.speed,
        showCaption: player.showCaption,
        follow: player.follow,
        autoNextChapter: player.autoNextChapter,
      };
  const values: Partial<Settings> = {};
  for (const [name, raw] of Object.entries(source)) {
    if (!Object.hasOwn(deckId ? deckFields : fields, name)) continue;
    const parsed = fields[name as keyof Settings].safeParse(raw);
    if (parsed.success) Object.assign(values, { [name]: parsed.data });
  }
  return { values, voice: fields.voice.safeParse(player.voiceEn).data };
}
