import { preferencesFor } from "../../../../../../src/modules/preferences/server";
import { z } from "zod";
import { pilotLanguageModel } from "../../../../../../src/agents/pilot";
import { AgentFailure } from "../../../../../../src/domain/agent-runtime";
import { imageSchema } from "../../../../../../src/domain/contracts";
import { voiceIdSchema } from "../../../../../../src/domain/decks";
import {
  currentOwner,
  fail,
  sameSiteWrite,
  serviceFailure,
} from "../../../../../../src/http/session";
import {
  getDeck,
  replaceCardInDeck,
  updateCardAudio,
  updateCardImage,
} from "../../../../../../src/storage/decks";
import { cacheImage } from "../../../../../../src/storage/media";
import {
  regenerateCardAudio,
  regenerateCardField,
  regenerateCardImage,
  searchImagesForCard,
} from "../../../../../../src/workflow/card-actions";

type Params = { params: Promise<{ id: string; cardId: string }> };

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("searchImages"),
    query: z.string().trim().max(120).optional(),
  }),
  z.object({
    action: z.literal("selectImage"),
    asset: imageSchema,
  }),
  z.object({
    action: z.literal("regenerateImage"),
  }),
  z.object({
    action: z.literal("removeImage"),
  }),
  z.object({
    action: z.literal("regenerateAudio"),
    roles: z
      .array(z.enum(["word", "source", "example"]))
      .min(1)
      .max(3),
    voice: voiceIdSchema.optional(),
    speed: z.number().min(0.75).max(1.25).default(1),
    exampleIndex: z.number().int().nonnegative().optional(),
  }),
  z.object({
    action: z.literal("regenerateField"),
    field: z.enum(["example", "translation", "meaning", "phonetics"]),
    revision: z.number().int().positive(),
    accent: z.enum(["en-US", "en-GB"]).optional(),
  }),
]);

export async function POST(request: Request, { params }: Params) {
  if (!sameSiteWrite(request)) return fail("Solicitud externa rechazada.", 403);
  const { id, cardId } = await params;
  const owner = await currentOwner();
  if (
    !owner ||
    !z.uuid().safeParse(id).success ||
    !z.uuid().safeParse(cardId).success
  ) {
    return fail("Tarjeta no encontrada.", 404);
  }
  const parsed = actionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Revisa los datos de la solicitud.");
  const body = parsed.data;

  try {
    const deck = await getDeck(owner, id);
    const card = deck?.cards.find((item) => item.id === cardId);
    if (!deck || !card || deck.stage !== "completed") {
      return fail("Tarjeta no encontrada o deck en proceso.", 404);
    }

    if (body.action === "searchImages") {
      const candidates = await searchImagesForCard(card, body.query);
      return Response.json({ candidates });
    }

    if (body.action === "selectImage") {
      const assetKey =
        body.asset.assetKey ||
        (await cacheImage(body.asset, AbortSignal.timeout(15_000)));
      if (!assetKey) {
        return fail("No pudimos descargar esa imagen desde su fuente.", 422);
      }
      const attached = {
        ...body.asset,
        assetKey,
        originKind: "manual" as const,
        isSemanticFallback: false,
      };
      const existingCandidates = card.visualCandidates ?? [];
      const merged = [
        attached,
        ...existingCandidates.filter(
          (item) =>
            (item.imageUrl || item.title) !==
            (attached.imageUrl || attached.title),
        ),
      ].slice(0, 6);
      const updated = await updateCardImage(owner, id, cardId, {
        image: attached,
        imageStatus: "attached",
        imageResolution: {
          strategy: card.visual?.visualStrategy ?? "search",
          outcome: "retrieved",
          reason: "Imagen seleccionada manualmente por el estudiante.",
        },
        visualCandidates: merged,
      });
      return updated
        ? Response.json({ card: updated })
        : fail("Tarjeta no encontrada.", 404);
    }

    if (body.action === "regenerateImage") {
      const result = await regenerateCardImage(card);
      const updated = await updateCardImage(owner, id, cardId, result);
      return updated
        ? Response.json({ card: updated })
        : fail("Tarjeta no encontrada.", 404);
    }

    if (body.action === "removeImage") {
      const updated = await updateCardImage(owner, id, cardId, {
        image: undefined,
        imageStatus: "omitted",
        imageResolution: {
          strategy: "none",
          outcome: "omitted",
          reason: "Imagen retirada manualmente por el usuario.",
        },
      });
      return updated
        ? Response.json({ card: updated })
        : fail("Tarjeta no encontrada.", 404);
    }

    if (body.action === "regenerateAudio") {
      const clips = await regenerateCardAudio(card, {
        roles: body.roles,
        voice: body.voice ?? (await preferencesFor(owner)).voice,
        speed: body.speed,
        exampleIndex: body.exampleIndex,
      });
      if (!clips.length) {
        return fail(
          "No se pudo sintetizar audio para esta selección sin arriesgar la pronunciación.",
          422,
        );
      }
      const updated = await updateCardAudio(owner, id, cardId, clips);
      return updated
        ? Response.json({ card: updated })
        : fail("Tarjeta no encontrada.", 404);
    }

    // regenerateField
    const nextDraft = await regenerateCardField(
      card,
      body.field,
      body.accent ?? card.phonetics?.accent ?? "en-US",
      body.field === "phonetics" ? undefined : await pilotLanguageModel(owner),
    );
    const updated = await replaceCardInDeck(
      owner,
      id,
      cardId,
      body.revision,
      () => nextDraft,
    );
    if (updated === "conflict") {
      return fail("La tarjeta cambió antes de regenerar. Recarga.", 409);
    }
    return updated
      ? Response.json({ card: updated })
      : fail("Tarjeta no encontrada.", 404);
  } catch (error) {
    if (error instanceof AgentFailure) return fail(error.message, 409);
    if (
      error instanceof Error &&
      /^(El proveedor|Se alcanzó|La clave|OpenRouter|Gemini|No se pudo|No pudimos)/.test(
        error.message,
      )
    ) {
      return fail(error.message, 422);
    }
    return serviceFailure(error);
  }
}
