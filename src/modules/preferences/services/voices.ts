import type { Settings } from "../schemas/preferences.schema.ts";

export const englishVoices = [
  {
    id: "af_heart",
    name: "Heart",
    accent: "Estadounidense",
    initials: "US",
    gender: "femenina",
  },
  {
    id: "am_michael",
    name: "Michael",
    accent: "Estadounidense",
    initials: "US",
    gender: "masculina",
  },
  {
    id: "bf_emma",
    name: "Emma",
    accent: "Británica",
    initials: "UK",
    gender: "femenina",
  },
  {
    id: "bm_george",
    name: "George",
    accent: "Británica",
    initials: "UK",
    gender: "masculina",
  },
] as const;

export const spanishVoices = [
  { value: "ef_dora", label: "Dora · femenina" },
  { value: "em_alex", label: "Alex · masculina" },
  { value: "em_santa", label: "Santa · narrador" },
] as const;

function inheritedOption(name: string) {
  return { value: "" as const, label: `Usar Ajustes · ${name}` };
}
export function englishVoiceOptions(
  inherited: Settings["voice"],
  previous?: string,
) {
  const current = englishVoices.find((v) => v.id === inherited);
  return [
    inheritedOption(current?.name ?? inherited),
    ...englishVoices.map(({ id, name, initials, gender }) => ({
      value: id,
      label: [
        name,
        initials === "UK" ? "Reino Unido" : "EE. UU.",
        gender,
        id === previous ? "Anterior" : "",
      ]
        .filter(Boolean)
        .join(" · "),
    })),
  ];
}
export function spanishVoiceOptions(inherited: Settings["voiceEs"]) {
  const current = spanishVoices.find((v) => v.value === inherited);
  return [
    inheritedOption(current?.label.split(" · ")[0] ?? inherited),
    ...spanishVoices,
  ];
}
