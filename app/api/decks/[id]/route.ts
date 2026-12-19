import { z } from "zod";
import {
  editCardSchema,
  manualCardSchema,
  ratingSchema,
} from "../../../../src/domain/decks";
import {
  currentOwner,
  fail,
  sameSiteWrite,
  serviceFailure,
} from "../../../../src/http/session";
import { refreshPinOnResume } from "../../../../src/modules/agent-connections/server";
import {
  addManualCard,
  deleteCard,
  deleteDeck,
  editDeckDetails,
  getDeck,
  moveCard,
  pauseDeck,
  recordReview,
  reorderCard,
  retryDeck,
  updateCard,
} from "../../../../src/storage/decks";

type Params = { params: Promise<{ id: string }> };

const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("retry") }),
  z.object({ action: z.literal("retryFailed") }),
  z.object({ action: z.literal("pause") }),
  z.object({ action: z.literal("cancel") }),
  z.object({ action: z.literal("manual"), card: manualCardSchema }),
  z.object({
    action: z.literal("moveCard"),
    cardId: z.uuid(),
    target: z.uuid(),
  }),
  z.object({
    action: z.literal("edit"),
    cardId: z.uuid(),
    edit: editCardSchema,
  }),
  z.object({
    action: z.literal("review"),
    cardId: z.uuid(),
    eventId: z.uuid(),
    rating: ratingSchema,
    activeMs: z.number().int().min(0).max(300000).optional(),
    expectedInterval: z.number().int().min(0).max(90).optional(),
  }),
  z.object({
    action: z.literal("deleteCard"),
    cardId: z.uuid(),
  }),
  z.object({
    action: z.literal("details"),
    title: z.string().trim().min(1).max(100),
    description: z.string().trim().max(2000),
  }),
  z.object({
    action: z.literal("reorderCard"),
    cardId: z.uuid(),
    direction: z.enum(["up", "down"]),
  }),
]);

export async function GET(_request: Request, { params }: Params) {
  const { id } = await params;
  const owner = await currentOwner();
  if (!owner || !z.uuid().safeParse(id).success)
    return fail("Deck no encontrado.", 404);
  try {
    const deck = await getDeck(owner, id);
    return deck ? Response.json(deck) : fail("Deck no encontrado.", 404);
  } catch (error) {
    return serviceFailure(error);
  }
}

export async function DELETE(request: Request, { params }: Params) {
  if (!sameSiteWrite(request)) return fail("Solicitud externa rechazada.", 403);
  const { id } = await params;
  const owner = await currentOwner();
  if (!owner || !z.uuid().safeParse(id).success)
    return fail("Deck no encontrado.", 404);
  try {
    return (await deleteDeck(owner, id))
      ? Response.json({ ok: true })
      : fail("Deck no encontrado.", 404);
  } catch (error) {
    return serviceFailure(error);
  }
}

export async function PATCH(request: Request, { params }: Params) {
  if (!sameSiteWrite(request)) return fail("Solicitud externa rechazada.", 403);
  const { id } = await params;
  const owner = await currentOwner();
  if (!owner || !z.uuid().safeParse(id).success)
    return fail("Deck no encontrado.", 404);
  const parsed = command.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Revisa los datos de la solicitud.");
  const body = parsed.data;
  try {
    if (body.action === "pause" || body.action === "cancel") {
      return (await pauseDeck(owner, id, body.action === "cancel"))
        ? Response.json({ ok: true })
        : fail("Este mazo ya no está en generación.", 409);
    }
    if (body.action === "retry" || body.action === "retryFailed") {
      // Resuming is the explicit change that may release a lost connection.
      await refreshPinOnResume(owner, id);
      return (await retryDeck(owner, id, body.action === "retryFailed"))
        ? Response.json({ ok: true })
        : fail("Este deck no se puede reintentar.", 409);
    }
    if (body.action === "details") {
      return (await editDeckDetails(owner, id, body.title, body.description))
        ? Response.json({ ok: true })
        : fail("Mazo no disponible para editar.", 409);
    }
    if (body.action === "manual") {
      const card = await addManualCard(owner, id, body.card);
      return card
        ? Response.json({ card }, { status: 201 })
        : fail("Mazo no disponible.", 409);
    }
    if (body.action === "moveCard") {
      return (await moveCard(owner, id, body.target, body.cardId))
        ? Response.json({ ok: true })
        : fail(
            "No se pudo mover la tarjeta. Revisa el mazo de destino y si ya contiene ese significado.",
            409,
          );
    }
    if (body.action === "edit") {
      const result = await updateCard(owner, id, body.cardId, body.edit);
      if (result === "conflict")
        return fail(
          "La tarjeta cambió. Vuelve a abrirla antes de editar.",
          409,
        );
      return result
        ? Response.json({ ok: true, card: result })
        : fail("Tarjeta no encontrada.", 404);
    }
    if (body.action === "deleteCard") {
      return (await deleteCard(owner, id, body.cardId))
        ? Response.json({ ok: true })
        : fail("Tarjeta no encontrada.", 404);
    }
    if (body.action === "reorderCard") {
      return (await reorderCard(owner, id, body.cardId, body.direction))
        ? Response.json({ ok: true })
        : fail("Tarjeta no encontrada.", 404);
    }
    const review = await recordReview(
      owner,
      id,
      body.cardId,
      body.eventId,
      body.rating,
      body.activeMs,
      body.expectedInterval,
    );
    if (review === "schedule-conflict")
      return fail(
        "Esta tarjeta ya se repasó en otra sesión. Vuelve al mazo para actualizar la cola.",
        409,
      );
    return review
      ? Response.json(review)
      : fail("Tarjeta no encontrada o repaso incompatible.", 404);
  } catch (error) {
    return serviceFailure(error);
  }
}
