import { z } from "zod";
import {
  currentOwner,
  fail,
  sameSiteWrite,
  serviceFailure,
} from "../../../../../../../src/http/session";
import {
  getDeck,
  updateCardImage,
} from "../../../../../../../src/storage/decks";
import { saveUploadedImage } from "../../../../../../../src/storage/media";

type Params = { params: Promise<{ id: string; cardId: string }> };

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

  try {
    const deck = await getDeck(owner, id);
    const card = deck?.cards.find((item) => item.id === cardId);
    if (!deck || !card || deck.stage !== "completed") {
      return fail("Tarjeta no encontrada.", 404);
    }

    const form = await request.formData();
    const entry = form.get("file");
    if (!(entry instanceof File)) {
      return fail("Selecciona un archivo de imagen.");
    }
    if (entry.size > 2_000_000) {
      return fail("La imagen no puede superar los 2 MB.");
    }
    const bytes = new Uint8Array(await entry.arrayBuffer());
    const assetKey = await saveUploadedImage(bytes);
    const safeTitle =
      entry.name.replace(/[^\p{L}\p{N}._ -]/gu, "").slice(0, 80) ||
      "Imagen subida";
    const asset = {
      source: "manual" as const,
      assetKey,
      creator: "Subida por el usuario",
      title: safeTitle,
      license: "Uso personal",
      retrievedAt: new Date().toISOString(),
    };
    const updated = await updateCardImage(owner, id, cardId, {
      image: asset,
      imageStatus: "attached",
    });
    return updated
      ? Response.json({ card: updated })
      : fail("Tarjeta no encontrada.", 404);
  } catch (error) {
    if (
      error instanceof Error &&
      /^(La imagen|Solo se admiten)/.test(error.message)
    ) {
      return fail(error.message, 400);
    }
    return serviceFailure(error);
  }
}
