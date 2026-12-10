import { createDeckSchema } from "../../../src/domain/decks";
import {
  currentOwner,
  fail,
  sameSiteWrite,
  serviceFailure,
} from "../../../src/http/session";
import { enqueue, listDecks } from "../../../src/storage/decks";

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
  const parsed = createDeckSchema.safeParse(body);
  if (!parsed.success)
    return fail("Revisa el título, el texto y la cantidad de tarjetas.");
  try {
    return Response.json(
      { id: await enqueue((await currentOwner(true))!, parsed.data) },
      { status: 202 },
    );
  } catch (error) {
    return serviceFailure(error);
  }
}
