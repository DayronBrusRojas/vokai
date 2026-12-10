import { z } from "zod";
import {
  currentOwner,
  fail,
  serviceFailure,
} from "../../../../../../src/http/session";
import { getDeck } from "../../../../../../src/storage/decks";
import { readMedia } from "../../../../../../src/storage/media";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; key: string }> },
) {
  const { id, key } = await params;
  const owner = await currentOwner();
  if (!owner || !z.uuid().safeParse(id).success)
    return fail("Archivo no encontrado.", 404);
  try {
    const deck = await getDeck(owner, id);
    if (
      !deck?.cards.some(
        (card) =>
          card.image?.assetKey === key ||
          card.audio?.some((clip) => clip.assetKey === key),
      )
    ) {
      return fail("Archivo no encontrado.", 404);
    }
    const media = await readMedia(key);
    return media
      ? new Response(new Uint8Array(media.data), {
          headers: {
            "Content-Type": media.type,
            "Cache-Control": "private, max-age=3600",
            "X-Content-Type-Options": "nosniff",
          },
        })
      : fail("Archivo no encontrado.", 404);
  } catch (error) {
    return serviceFailure(error);
  }
}
