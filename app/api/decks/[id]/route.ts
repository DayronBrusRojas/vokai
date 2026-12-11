import { z } from "zod";
import { editCardSchema, ratingSchema } from "../../../../src/domain/decks";
import {
  currentOwner,
  fail,
  sameSiteWrite,
  serviceFailure,
} from "../../../../src/http/session";
import {
  deleteCard,
  deleteDeck,
  getDeck,
  recordReview,
  reorderCard,
  retryDeck,
  updateCard,
} from "../../../../src/storage/decks";

type Params = { params: Promise<{ id: string }> };

const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("retry") }),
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
  }),
  z.object({
    action: z.literal("deleteCard"),
    cardId: z.uuid(),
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
    if (body.action === "retry") {
      return (await retryDeck(owner, id))
        ? Response.json({ ok: true })
        : fail("Este deck no se puede reintentar.", 409);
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
    );
    return review
      ? Response.json(review)
      : fail("Tarjeta no encontrada o repaso incompatible.", 404);
  } catch (error) {
    return serviceFailure(error);
  }
}
