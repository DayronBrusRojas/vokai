import { z } from "zod";
import {
  currentOwner,
  fail,
  serviceFailure,
} from "../../../../../../src/http/session";
import { readMedia } from "../../../../../../src/storage/media";
import { readingHasMedia } from "../../../../../../src/storage/readings";

const imageKey = /^[a-f0-9]{64}\.(?:jpeg|png|webp)$/;

// Serves only the cover or a chapter illustration of this reading, and only to its owner.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; key: string }> },
) {
  const { id, key } = await params;
  const owner = await currentOwner();
  if (!owner || !z.uuid().safeParse(id).success || !imageKey.test(key))
    return fail("Archivo no encontrado.", 404);
  try {
    if (!(await readingHasMedia(owner, id, key)))
      return fail("Archivo no encontrado.", 404);
    const media = await readMedia(key);
    return media
      ? new Response(new Uint8Array(media.data), {
          headers: {
            "Content-Type": media.type,
            "Cache-Control": "private, max-age=86400, immutable",
            "X-Content-Type-Options": "nosniff",
            "Cross-Origin-Resource-Policy": "same-origin",
          },
        })
      : fail("Archivo no encontrado.", 404);
  } catch (error) {
    return serviceFailure(error);
  }
}
