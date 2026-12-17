import { currentOwner, fail } from "../../../src/http/session";
import {
  pronunciationEntry,
  pronunciationList,
} from "../../../src/domain/pronunciation";
import { renderSpeech } from "../../../src/providers/kokoro";
import { readMedia } from "../../../src/storage/media";

export async function GET(request: Request) {
  if (!(await currentOwner())) return fail("Inicia sesión.", 401);
  const params = new URL(request.url).searchParams;
  const word = params.get("word") ?? "";
  const variant = params.get("variant");
  const headers = { "Cache-Control": "private, no-store" };
  if (variant === null)
    return Response.json(pronunciationList(word), { headers });
  const entry = pronunciationEntry(word);
  const sound = entry?.variants[Number(variant)];
  if (!entry || !/^\d$/.test(variant) || !sound)
    return fail("Pronunciación no disponible.", 404);
  try {
    const key = await renderSpeech(
      entry.word,
      { voice: "af_heart", speed: 1, interactive: true },
      AbortSignal.timeout(60000),
      { targetWord: entry.word, kokoroIpa: sound.kokoroIpa },
    );
    const media = key && (await readMedia(key));
    if (media && media.type === "audio/wav")
      return new Response(new Uint8Array(media.data), {
        headers: { ...headers, "Content-Type": media.type },
      });
  } catch {
    // Serve a generic error without logging the requested vocabulary.
  }
  return fail("No se pudo preparar el audio.", 503);
}
