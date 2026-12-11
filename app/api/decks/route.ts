import { z } from "zod";
import { createDeckSchema } from "../../../src/domain/decks";
import {
  currentOwner,
  fail,
  sameSiteWrite,
  serviceFailure,
} from "../../../src/http/session";
import {
  createEmptyDeck,
  enqueue,
  listDecks,
} from "../../../src/storage/decks";

export async function GET() {
  try {
    return Response.json(await listDecks((await currentOwner(true))!));
  } catch (error) {
    return serviceFailure(error);
  }
}

export async function POST(request: Request) {
  if (!sameSiteWrite(request)) return fail("Solicitud externa rechazada.", 403);
  const body = await request.json().catch(() => null);
  if (body?.kind === "empty") {
    const empty = z
      .object({ requestId: z.uuid(), title: z.string().trim().min(1).max(100) })
      .safeParse(body);
    if (!empty.success) return fail("Escribe un nombre para el mazo.");
    try {
      const { requestId, title } = empty.data;
      return Response.json(
        {
          id: await createEmptyDeck(
            (await currentOwner(true))!,
            requestId,
            title,
          ),
        },
        { status: 201 },
      );
    } catch (error) {
      return serviceFailure(error);
    }
  }
  const parsed = createDeckSchema.safeParse(body);
  if (!parsed.success)
    return fail("Revisa el título, el texto y la cantidad de tarjetas.");
  try {
    const target = z
      .uuid()
      .nullable()
      .safeParse(body?.targetDeckId ?? null);
    if (!target.success) return fail("Selecciona un mazo de destino válido.");
    const id = await enqueue(
      (await currentOwner(true))!,
      parsed.data,
      target.data,
    );
    return id
      ? Response.json({ id }, { status: 202 })
      : fail("Mazo de destino no disponible.", 409);
  } catch (error) {
    return serviceFailure(error);
  }
}
