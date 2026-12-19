import { z } from "zod";

export const maxPastedCharacters = 60_000;

const labelSchema = z.discriminatedUnion("origin", [
  z.object({
    origin: z.literal("source"),
    value: z.string().min(1),
    reference: z.url(),
    version: z.string().min(1),
  }),
  z.object({
    origin: z.literal("estimate"),
    value: z.string().min(1),
    method: z.string().min(1),
  }),
  z.object({ origin: z.literal("unknown") }),
]);

export const requestSchema = z.object({
  version: z.literal(1),
  requestId: z.string().min(1).max(100),
  source: z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("text"),
      text: z.string().trim().min(20).max(maxPastedCharacters),
    }),
    z.object({
      kind: z.literal("url"),
      url: z.url({ protocol: /^https?$/ }).max(2048),
    }),
  ]),
  target: z.literal("en"),
  native: z.literal("es"),
  level: z.enum(["A1", "A2", "B1", "B2", "C1", "C2"]),
  maxCards: z.number().int().min(1),
});

export const phoneticVariantSchema = z.object({
  entryKey: z.string().min(1).max(120),
  arpabet: z.string().max(300).optional(),
  ipa: z.string().min(1).max(120),
  kokoroIpa: z.string().max(120),
  spanishApprox: z.string().max(120),
  syllables: z.array(z.string().min(1).max(40)).max(12),
  stressedSyllable: z.number().int().nonnegative(),
  accent: z.enum(["en-US", "en-GB"]),
  origin: z.enum(["source", "estimate"]),
  posHint: z.string().max(80).optional(),
  senseHint: z.string().max(120).optional(),
});

export const phoneticsSchema = z.object({
  ipa: z.string().min(1).max(160),
  kokoroIpa: z.string().max(160).optional(),
  spanishApprox: z.string().max(160).optional(),
  syllables: z.array(z.string().min(1).max(40)).max(16).optional(),
  stressedSyllable: z.number().int().nonnegative().optional(),
  accent: z.enum(["en-US", "en-GB"]),
  origin: z.enum(["source", "estimate", "unavailable"]),
  verification: z.enum(["verified", "estimated", "unavailable"]),
  provenance: z
    .object({
      source: z.string().min(1).max(120),
      version: z.string().min(1).max(60),
      reference: z.string().max(300).optional(),
      entryKey: z.string().max(120).optional(),
      note: z.string().max(240).optional(),
    })
    .optional(),
  variants: z.array(phoneticVariantSchema).max(6).optional(),
  selectedVariantIndex: z.number().int().nonnegative().optional(),
  matchedByContext: z.boolean().optional(),
  ambiguous: z.boolean().optional(),
});

export const visualDirectionSchema = z.object({
  senseId: z.string().min(1).max(120),
  visualStrategy: z.enum(["search", "generate", "none"]).optional(),
  targetConcept: z.string().min(1).max(220).optional(),
  visualDescription: z.string().min(1).max(400).optional(),
  concept: z.string().min(1).max(300),
  searchQuery: z.string().min(1).max(120),
  searchQueries: z.array(z.string().min(1).max(120)).max(6).optional(),
  alternatives: z.array(z.string().min(1).max(120)).max(4),
  sceneKeywords: z.array(z.string().min(1).max(60)).max(10).optional(),
  avoidTerms: z.array(z.string().min(1).max(60)).max(10).optional(),
  requiredVisualElements: z.array(z.string().min(1).max(120)).max(8).optional(),
  forbiddenAssociations: z.array(z.string().min(1).max(120)).max(8).optional(),
  reasoning: z.string().max(400).optional(),
  confidence: z.number().min(0).max(1).optional(),
  generationPrompt: z.string().min(1).max(800),
  relevanceCriteria: z.array(z.string().min(1).max(200)).min(1).max(4),
  suitability: z.enum(["recommended", "optional", "omit"]),
});

export const imageSchema = z
  .object({
    source: z.enum([
      "commons",
      "openverse",
      "wikipedia",
      "pexels",
      "pixabay",
      "generated",
      "manual",
    ]),
    originKind: z
      .enum(["retrieved", "generated", "manual", "reused"])
      .optional(),
    generatorModel: z.string().max(120).optional(),
    isSemanticFallback: z.boolean().optional(),
    sourceUrl: z.url({ protocol: /^https$/ }).optional(),
    imageUrl: z.url({ protocol: /^https$/ }).optional(),
    assetKey: z
      .string()
      .regex(/^[a-f0-9]{64}\.(jpeg|png|webp)$/)
      .optional(),
    creator: z.string().min(1),
    title: z.string().min(1),
    license: z.string().min(1),
    licenseUrl: z.url({ protocol: /^https?$/ }).optional(),
    description: z.string().max(500).optional(),
    categories: z.array(z.string().max(120)).max(16).optional(),
    width: z.number().int().positive().optional(),
    height: z.number().int().positive().optional(),
    retrievedAt: z.iso.datetime(),
  })
  .superRefine((img, ctx) => {
    if (
      img.source !== "manual" &&
      img.source !== "generated" &&
      (!img.sourceUrl || !img.imageUrl)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["imageUrl"],
        message: "Remote images require sourceUrl and imageUrl",
      });
    }
  });

const translatedSentenceSchema = z.object({
  text: z.string().min(1).max(600),
  translation: z.string().min(1).max(600),
});

export const cardSchema = z
  .object({
    id: z.string().min(1).max(120),
    senseId: z.string().min(1).max(120),
    lemma: z.string().min(1).max(120),
    originalForm: z.string().min(1).max(120),
    partOfSpeech: z.string().min(1).max(60),
    gloss: z.string().min(1).max(500),
    translation: z.string().min(1).max(500),
    evidence: translatedSentenceSchema.extend({
      sentenceId: z.string().min(1),
      start: z.number().int().nonnegative(),
      originalQuote: z.string().max(600).optional(),
      targetOffset: z.number().int().nonnegative().optional(),
      context: z
        .object({
          text: z.string().min(1).max(maxPastedCharacters),
          start: z.number().int().nonnegative(),
        })
        .optional(),
    }),
    examples: z.array(translatedSentenceSchema).min(1).max(4),
    classification: z.object({
      cefr: labelSchema,
      frequency: labelSchema,
      register: labelSchema,
      priority: labelSchema,
      ipa: labelSchema,
    }),
    phonetics: phoneticsSchema.optional(),
    visual: visualDirectionSchema.optional(),
    image: imageSchema.optional(),
    visualCandidates: z.array(imageSchema).max(6).optional(),
    audio: z
      .array(
        z.object({
          role: z.enum(["word", "source", "example"]),
          exampleIndex: z.number().int().nonnegative().optional(),
          assetKey: z.string().min(1),
          locale: z.enum(["en-US", "en-GB"]),
          voice: z.string().min(1),
          speed: z.number().positive(),
          provider: z.string().min(1),
        }),
      )
      .max(8)
      .optional(),
    revision: z.number().int().min(1),
  })
  .superRefine((card, ctx) => {
    if (card.visual && card.visual.senseId !== card.senseId) {
      ctx.addIssue({
        code: "custom",
        path: ["visual", "senseId"],
        message: "Visual plan must describe this sense",
      });
    }
    const checkSentence = card.evidence.originalQuote || card.evidence.text;
    if (
      !card.evidence.text.includes(card.originalForm) &&
      !checkSentence.includes(card.originalForm)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["originalForm"],
        message: "Original form must occur in evidence",
      });
    }
  });

export const deckResultSchema = z.object({
  version: z.literal(1),
  requestId: z.string().min(1).max(100),
  cards: z.array(cardSchema).min(1),
});

export type GenerationRequest = z.infer<typeof requestSchema>;
export type DeckResult = z.infer<typeof deckResultSchema>;
export type Card = z.infer<typeof cardSchema>;
export type VisualDirection = z.infer<typeof visualDirectionSchema>;
export type ImageAsset = z.infer<typeof imageSchema>;
export type Phonetics = z.infer<typeof phoneticsSchema>;

export function validateDeckResult(
  request: GenerationRequest,
  sourceText: string,
  value: unknown,
): DeckResult {
  const result = deckResultSchema.parse(value);
  if (
    result.requestId !== request.requestId ||
    result.cards.length > request.maxCards
  ) {
    throw new Error("Result does not match the request");
  }

  const senses = new Set<string>();
  const ids = new Set<string>();
  for (const card of result.cards) {
    const { start, text } = card.evidence;
    if (sourceText.slice(start, start + text.length) !== text) {
      throw new Error("Card evidence does not match the source");
    }
    const { context, targetOffset } = card.evidence;
    if (
      targetOffset !== undefined &&
      text.slice(targetOffset, targetOffset + card.originalForm.length) !==
        card.originalForm
    )
      throw new Error("Card evidence target does not match the source");
    if (
      context &&
      (sourceText.slice(context.start, context.start + context.text.length) !==
        context.text ||
        start < context.start ||
        start + text.length > context.start + context.text.length)
    )
      throw new Error(
        "Card evidence context does not contain the original quote",
      );
    if (senses.has(card.senseId) || ids.has(card.id)) {
      throw new Error("Duplicate sense or card id");
    }
    const { ipa, ...otherLabels } = card.classification;
    if (Object.values(otherLabels).some((label) => label.origin === "source")) {
      throw new Error(
        "Source-backed labels require independent lexical verification",
      );
    }
    if (
      ipa.origin === "source" &&
      !ipa.reference.includes("cmudict") &&
      card.phonetics?.origin !== "source"
    ) {
      throw new Error(
        "Source-backed IPA requires verified phonetic dictionary provenance",
      );
    }
    senses.add(card.senseId);
    ids.add(card.id);
  }
  return result;
}
