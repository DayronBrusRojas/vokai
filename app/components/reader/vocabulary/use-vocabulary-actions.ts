"use client";

import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { ReadingTerm } from "../../../../src/domain/reading";
import type { LookupPanel } from "../lookup/use-lookup-panel";
import { loadAudioSettings } from "../../study/maze-options";
import { api, messageOf, termKey, wait } from "../reading-api";

const AUDIO_ATTEMPTS = 65;
const AUDIO_RETRY_MS = 450;

export type TermAction = "save" | "known" | "remove";

function confirmation(action: TermAction, readingTitle: string) {
  if (action === "save")
    return `Guardada en el vocabulario de ${readingTitle}.`;
  if (action === "known") return "Marcada como conocida.";
  return "Retirado de Mi vocabulario.";
}

/** Save, mark known, pronounce and turn saved senses into cards. */
export function useVocabularyActions({
  vocabulary,
  readingTitle,
  target,
  panel,
  setTerms,
  setNotice,
  onDeck,
}: {
  vocabulary: string;
  readingTitle: string;
  target: string;
  panel: LookupPanel;
  setTerms: Dispatch<SetStateAction<ReadingTerm[]>>;
  setNotice: (notice: string) => void;
  onDeck: (id: string) => void;
}) {
  const [speaking, setSpeaking] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const requestIds = useRef(new Map<string, string>());
  const { cacheRef, setPanel } = panel;

  async function termAction(
    term: ReadingTerm,
    action: TermAction,
    meaning?: string,
  ) {
    setNotice("");
    try {
      const updated = await api<ReadingTerm>(vocabulary, {
        action,
        termId: term.id,
        meaning,
      });
      const stored = { ...updated, deckIds: term.deckIds };
      cacheRef.current.clear();
      cacheRef.current.set(termKey(stored), stored);
      setTerms((current) => [
        ...current
          .filter((item) => item.id !== stored.id)
          .map((item) =>
            item.senseKey && item.senseKey === stored.senseKey
              ? {
                  ...item,
                  status: stored.status,
                  meaning: stored.meaning ?? item.meaning,
                }
              : item,
          ),
        stored,
      ]);
      setPanel((current) =>
        current?.term?.id === updated.id
          ? { ...current, term: stored }
          : current,
      );
      const fromCard = panel.panel?.term?.id === term.id && action !== "remove";
      setNotice(fromCard ? "" : confirmation(action, readingTitle));
    } catch (failure) {
      setNotice(messageOf(failure));
    }
  }

  async function pronounce(term: ReadingTerm, variant?: number) {
    const version = panel.versionRef.current;
    panel.pauseAudio();
    setSpeaking(true);
    try {
      const clip =
        variant === undefined
          ? term.pronunciations?.find((item) => item.ipa === term.ipa)
          : term.pronunciations?.[variant];
      if (clip && (variant !== undefined || !term.audio))
        return await panel.playAudio(clip.audioUrl);
      if (term.audio)
        return await panel.playAudio(`${vocabulary}?audio=${term.id}`);
      for (let attempt = 0; attempt < AUDIO_ATTEMPTS; attempt++) {
        const result = await api<{ url: string } | { pending: true }>(
          vocabulary,
          { action: "audio", termId: term.id },
        );
        if (!panel.isCurrent(version)) return;
        if ("url" in result) {
          const ready = { ...term, audio: true };
          cacheRef.current.set(termKey(term), ready);
          setPanel((current) =>
            current?.term?.id === term.id
              ? { ...current, term: ready }
              : current,
          );
          return await panel.playAudio(result.url);
        }
        await wait(AUDIO_RETRY_MS);
        if (!panel.isCurrent(version)) return;
      }
      throw new Error(
        "La pronunciación sigue en preparación. Vuelve a intentarlo.",
      );
    } catch (failure) {
      setNotice(messageOf(failure));
    } finally {
      setSpeaking(false);
    }
  }

  async function prepare(termId?: string) {
    setPreparing(true);
    setNotice("");
    // A retried request keeps its id so the server does not duplicate cards.
    const requestKey = `${target}:${termId ?? "all"}`;
    const requestId = requestIds.current.get(requestKey) ?? crypto.randomUUID();
    requestIds.current.set(requestKey, requestId);
    try {
      const result = await api<{ id: string }>(vocabulary, {
        action: "prepare",
        requestId,
        target: target && target !== "new" ? target : null,
        newDeck: target === "new",
        termId,
        voice: loadAudioSettings().voice,
      });
      onDeck(result.id);
    } catch (failure) {
      setNotice(messageOf(failure));
    } finally {
      setPreparing(false);
    }
  }

  return { termAction, pronounce, prepare, speaking, preparing };
}

export type VocabularyActions = ReturnType<typeof useVocabularyActions>;
