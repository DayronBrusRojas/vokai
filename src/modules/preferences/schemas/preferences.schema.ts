import { z } from "zod";
import { voiceIdSchema } from "../../../domain/decks.ts";

export const spanishVoice = z.enum(["ef_dora", "em_alex", "em_santa"]);
const voices = { voice: voiceIdSchema, voiceEs: spanishVoice };
export const playback = {
  playbackRate: z.literal([0.8, 1, 1.2]),
  audioPauseMs: z.literal([300, 400, 500]),
  autoAudio: z.boolean(),
  autoFront: z.boolean(),
  autoWord: z.boolean(),
  autoSource: z.boolean(),
  autoExample: z.boolean(),
};
const globalFields = {
  ...voices,
  ...playback,
  engine: z.enum(["auto", "agent", "local"]),
  lang: z.enum(["es", "en"]),
  speed: z.number().min(0.75).max(1.5),
  showCaption: z.boolean(),
  follow: z.boolean(),
  autoNextChapter: z.boolean(),
};
const limit = z.number().int().min(0).max(10000);
export const deckFields = {
  ...playback,
  imagePosition: z.enum(["front", "back", "hidden"]),
  showIpa: z.boolean(),
  showSpanishApprox: z.boolean(),
  showSentence: z.boolean(),
  contextHint: z.boolean(),
  showExample: z.boolean(),
  showEnglishDefinition: z.boolean(),
  showIrregular: z.boolean(),
  showAdvanced: z.boolean(),
  showTranslation: z.boolean(),
  order: z.enum(["deck", "new", "review"]),
  newLimit: limit,
  reviewLimit: limit,
};
export const fields = { ...globalFields, ...deckFields };
export type Settings = {
  [K in keyof typeof fields]: z.infer<(typeof fields)[K]>;
};
export const settingsSchema = z.strictObject(fields).partial();
export const scopeSchema = z.union([
  z.literal("global"),
  z.templateLiteral([z.enum(["reading:", "deck:"]), z.uuid()]),
]);
const edit = z.record(
  z.string(),
  z.union([z.string(), z.number(), z.boolean(), z.null()]),
);
export const changeSchema = z
  .strictObject({
    owner: z.uuid(),
    scope: scopeSchema,
    changes: edit,
    expected: edit,
  })
  .refine(({ scope, changes, expected }) => {
    const allowed =
      scope === "global"
        ? globalFields
        : scope.startsWith("reading:")
          ? voices
          : deckFields;
    const keys = Object.keys(changes);
    return (
      keys.length > 0 &&
      keys.length === Object.keys(expected).length &&
      keys.every((key) => {
        if (!Object.hasOwn(allowed, key) || !Object.hasOwn(expected, key))
          return false;
        const schema = fields[key as keyof typeof fields];
        return [changes[key], expected[key]].every(
          (value) => value === null || schema.safeParse(value).success,
        );
      })
    );
  });
export const rowSchema = z.object({
  scope: scopeSchema,
  settings: settingsSchema,
  revision: z.number().int().positive(),
});
export const snapshotSchema = z.object({
  owner: z.uuid(),
  rows: z.array(rowSchema),
});
