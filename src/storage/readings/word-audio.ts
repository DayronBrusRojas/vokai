import type { VoiceId } from "../../domain/decks.ts";
import type { LookupRow } from "./vocabulary.ts";

export function audioForVoice(term: LookupRow, voice: VoiceId) {
  return term.audio_voice === voice
    ? term.audio_key
    : term.audio_variants?.[voice];
}
