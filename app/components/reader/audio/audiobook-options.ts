export const AUDIOBOOK_VOICES_ES = [
  { id: "ef_dora", label: "Dora · femenina" },
  { id: "em_alex", label: "Alex · masculina" },
  { id: "em_santa", label: "Santa · narrador" },
] as const;

export const AUDIOBOOK_VOICES_EN = [
  { id: "af_heart", label: "Heart · EE. UU. · femenina" },
  { id: "am_michael", label: "Michael · EE. UU. · masculina" },
  { id: "bf_emma", label: "Emma · Reino Unido · femenina" },
  { id: "bm_george", label: "George · Reino Unido · masculina" },
] as const;

export const AUDIOBOOK_MIN_SPEED = 0.75;
export const AUDIOBOOK_MAX_SPEED = 1.5;

export type AudiobookSettings = {
  lang: "es" | "en";
  voiceEs: "ef_dora" | "em_alex" | "em_santa";
  voiceEn: "af_heart" | "am_michael" | "bf_emma" | "bm_george";
  speed: number;
  showCaption: boolean;
  autoNextChapter: boolean;
  /** Highlight the paragraph being read and scroll to follow it. */
  follow: boolean;
};

export const defaultAudiobookSettings: AudiobookSettings = {
  lang: "es",
  voiceEs: "ef_dora",
  voiceEn: "af_heart",
  speed: 1,
  showCaption: true,
  autoNextChapter: true,
  follow: true,
};

export const STORAGE_KEY = "vokai-audiobook-settings";

export function parseSettings(raw: string | null): AudiobookSettings {
  try {
    return { ...defaultAudiobookSettings, ...JSON.parse(raw ?? "{}") };
  } catch {
    return defaultAudiobookSettings;
  }
}
