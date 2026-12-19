import type { z } from "zod";
import {
  fields,
  playback,
  type deckFields,
  type rowSchema,
  type changeSchema,
  type scopeSchema,
} from "./schemas/preferences.schema.ts";
export { spanishVoice } from "./schemas/preferences.schema.ts";

export {
  englishVoices,
  spanishVoices,
  englishVoiceOptions,
  spanishVoiceOptions,
} from "./services/voices.ts";
export { legacySettings } from "./services/legacy.ts";
export type PreferenceRow = z.infer<typeof rowSchema>;
export type Scope = z.infer<typeof scopeSchema>;
export type Change = z.infer<typeof changeSchema>;
export type Settings = {
  [K in keyof typeof fields]: z.infer<(typeof fields)[K]>;
};
export type DeckPreferences = Pick<Settings, keyof typeof deckFields>;
export type Patch = { [K in keyof Settings]?: Settings[K] | null };
export const playbackKeys = Object.keys(playback) as (keyof typeof playback)[];

export const defaults: Settings = {
  voice: "af_heart",
  voiceEs: "ef_dora",
  lang: "es",
  engine: "auto",
  speed: 1,
  follow: true,
  showCaption: true,
  autoNextChapter: true,
  playbackRate: 1,
  audioPauseMs: 400,
  autoAudio: true,
  autoFront: true,
  autoWord: true,
  autoSource: true,
  autoExample: true,
  imagePosition: "back",
  showIpa: true,
  showSpanishApprox: false,
  showSentence: true,
  contextHint: false,
  showExample: true,
  showEnglishDefinition: false,
  showIrregular: true,
  showAdvanced: false,
  showTranslation: true,
  newLimit: 20,
  reviewLimit: 200,
  order: "deck",
};
export function resolvePreferences(
  rows: PreferenceRow[],
  scope: Scope = "global",
) {
  const global = {
    ...defaults,
    ...rows.find((r) => r.scope === "global")?.settings,
  };
  const explicit = rows.find((r) => r.scope === scope)?.settings ?? {};
  return { global, explicit, effective: { ...global, ...explicit } };
}

export function preferenceChange(
  owner: string,
  rows: PreferenceRow[],
  scope: Scope,
  changes: Patch,
): Change {
  const { explicit } = resolvePreferences(rows, scope);
  return {
    owner,
    scope,
    changes,
    expected: Object.fromEntries(
      Object.keys(changes).map((k) => [
        k,
        explicit[k as keyof Settings] ?? null,
      ]),
    ),
  };
}

export type Narration = Pick<
  Settings,
  | "voice"
  | "voiceEs"
  | "lang"
  | "speed"
  | "follow"
  | "autoNextChapter"
  | "showCaption"
>;
export function narrationRequest(
  endpoint: string,
  chapter: number,
  paragraph: number,
  settings: Narration,
) {
  const { lang, speed } = settings;
  const voice = lang === "es" ? settings.voiceEs : settings.voice;
  return `${endpoint}/audiobook?chapter=${chapter}&paragraph=${paragraph}&lang=${lang}&voice=${voice}&speed=${speed.toFixed(2)}&mode=meta`;
}
