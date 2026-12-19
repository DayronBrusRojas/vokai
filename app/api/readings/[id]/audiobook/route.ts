import { preferencesFor } from "../../../../../src/modules/preferences/server";
import { spanishVoice as spanishVoiceSchema } from "../../../../../src/modules/preferences/policy";
import { voiceIdSchema as englishVoiceSchema } from "../../../../../src/domain/decks";
import { z } from "zod";
import {
  currentOwner,
  fail,
  serviceFailure,
} from "../../../../../src/http/session";
import {
  KOKORO_VOICES,
  renderSpeech,
  type KokoroVoice,
} from "../../../../../src/providers/kokoro";
import {
  KOKORO_SPANISH_VOICES,
  renderSpanishSpeech,
  type KokoroSpanishVoice,
} from "../../../../../src/providers/kokoro-spanish";
import { translateEnglishToSpanish } from "../../../../../src/providers/local-translator";
import {
  getCachedSpanishParagraph,
  getReadingParagraphText,
  paragraphSourceHash,
  saveCachedSpanishParagraph,
} from "../../../../../src/storage/audiobook";
import { readMedia } from "../../../../../src/storage/media";
import { mediaResponse } from "../../../../../src/http/media-response";
import { savedParagraphTranslation } from "../../../../../src/modules/chapter-translation/server";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  const owner = await currentOwner();
  const { id } = await params;
  if (!owner || !z.uuid().safeParse(id).success) {
    return fail("Lectura no encontrada.", 404);
  }

  const query = new URL(request.url).searchParams;
  const chapter = Number(query.get("chapter") ?? "0");
  const paragraph = Number(query.get("paragraph") ?? "0");
  const mode = query.get("mode") === "meta" ? "meta" : "audio";

  if (
    !Number.isInteger(chapter) ||
    chapter < 0 ||
    chapter > 500 ||
    !Number.isInteger(paragraph) ||
    paragraph < 0 ||
    paragraph > 5000
  ) {
    return fail("Párrafo o capítulo no válido.");
  }

  try {
    const prefs = await preferencesFor(owner, `reading:${id}`);
    const lang =
      z.enum(["en", "es"]).safeParse(query.get("lang")).data ?? prefs.lang;
    const speed =
      z
        .number()
        .min(0.75)
        .max(1.5)
        .safeParse(Number(query.get("speed"))).data ?? prefs.speed;
    const spanishVoice: KokoroSpanishVoice =
      spanishVoiceSchema.safeParse(query.get("voice")).data ?? prefs.voiceEs;
    const englishVoice: KokoroVoice =
      englishVoiceSchema.safeParse(query.get("voice")).data ?? prefs.voice;
    const englishText = await getReadingParagraphText(
      owner,
      id,
      chapter,
      paragraph,
    );
    if (!englishText?.trim()) {
      return fail("Párrafo no encontrado.", 404);
    }

    const signal = AbortSignal.any([
      request.signal,
      AbortSignal.timeout(45_000),
    ]);

    let spokenText = englishText;
    let spanishText: string | undefined;
    let assetKey: string | undefined;

    if (lang === "es") {
      const hash = paragraphSourceHash(englishText);
      // Prefer the literary translation shown in the reader, if any.
      spanishText =
        (await savedParagraphTranslation(
          owner,
          id,
          chapter,
          paragraph,
          hash,
        )) ??
        (await getCachedSpanishParagraph(owner, id, chapter, paragraph, hash));
      if (!spanishText) {
        spanishText = await translateEnglishToSpanish(englishText, signal);
        if (spanishText) {
          await saveCachedSpanishParagraph(
            owner,
            id,
            chapter,
            paragraph,
            hash,
            spanishText,
          );
        }
      }
      spokenText = spanishText || englishText;
      assetKey = await renderSpanishSpeech(
        spokenText,
        { voice: spanishVoice, speed },
        signal,
      );
    } else {
      assetKey = await renderSpeech(
        englishText,
        {
          voice: englishVoice,
          speed,
          interactive: true,
        },
        signal,
      );
    }

    if (!assetKey) {
      return fail("No se pudo generar el audio para este párrafo.", 422);
    }

    if (mode === "meta") {
      const selectedVoice = lang === "es" ? spanishVoice : englishVoice;
      const audioUrl = `/api/readings/${id}/audiobook?chapter=${chapter}&paragraph=${paragraph}&lang=${lang}&voice=${selectedVoice}&speed=${speed.toFixed(2)}&mode=audio`;
      return Response.json(
        {
          chapter,
          paragraph,
          lang,
          voice: selectedVoice,
          voiceLabel:
            lang === "es"
              ? KOKORO_SPANISH_VOICES[spanishVoice].label
              : KOKORO_VOICES[englishVoice].label,
          spanishText: spanishText ?? null,
          audioUrl,
        },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }

    const media = await readMedia(assetKey);
    if (!media) return fail("Audio no disponible.", 404);

    return mediaResponse(request, media);
  } catch (error) {
    if (request.signal.aborted) {
      return new Response(null, { status: 499 });
    }
    return serviceFailure(error);
  }
}
