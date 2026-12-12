import { voiceIdSchema, type VoiceId } from "../../../src/domain/decks";
import { currentOwner, fail } from "../../../src/http/session";
import { renderSpeech } from "../../../src/providers/kokoro";
import { readMedia } from "../../../src/storage/media";

export const runtime = "nodejs";

const pending = new Map<VoiceId, ReturnType<typeof renderSpeech>>();
const sentence = "The morning light fell across the open book.";

export async function GET(request: Request) {
  if (!(await currentOwner()))
    return fail("Abre tu espacio de estudio para escuchar las voces.", 401);
  const voice = voiceIdSchema.safeParse(
    new URL(request.url).searchParams.get("voice"),
  );
  if (!voice.success) return fail("Voz no disponible.", 404);
  const id = voice.data;
  try {
    let sample = pending.get(id);
    if (!sample) {
      sample = renderSpeech(
        sentence,
        { voice: id, speed: 1, interactive: true },
        AbortSignal.timeout(60000),
      ).finally(() => pending.delete(id));
      pending.set(id, sample);
    }
    const key = await sample;
    const media = key && (await readMedia(key));
    if (!media || media.type !== "audio/wav")
      return fail("La muestra no está disponible.", 503);
    return new Response(new Uint8Array(media.data), {
      headers: {
        "Content-Type": media.type,
        "Cache-Control": "private, max-age=604800",
      },
    });
  } catch {
    return fail("No se pudo reproducir la muestra. Inténtalo de nuevo.", 503);
  }
}
