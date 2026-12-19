"use client";

import { useEffect, useRef, useState } from "react";
import { usePreferences } from "../../../src/modules/preferences";
import type { StudyCard } from "../../../src/domain/decks";
import { Pause, Play, Volume2 } from "lucide-react";

type AudioClip = NonNullable<StudyCard["audio"]>[number];

export function AudioControl(props: {
  deckId: string;
  card: StudyCard;
  role: "word" | "source" | "example";
  text: string;
  label: string;
  exampleIndex?: number;
  playbackRate?: number;
  shortcut?: string;
  compact?: boolean;
  study?: "label" | "icon";
  preload?: boolean;
  onManual?: () => void;
}) {
  const clip = props.card.audio?.find(
    (item) =>
      item.role === props.role &&
      (props.role !== "example" ||
        (item.exampleIndex ?? 0) === (props.exampleIndex ?? 0)),
  );
  const instanceKey = `${props.card.id}:${props.role}:${clip?.assetKey ?? "none"}`;
  return <AudioControlInner key={instanceKey} {...props} clip={clip} />;
}

function AudioControlInner({
  deckId,
  card,
  role,
  text,
  label,
  clip,
  playbackRate,
  shortcut,
  compact = false,
  study,
  preload = false,
  onManual,
}: {
  deckId: string;
  card: StudyCard;
  role: "word" | "source" | "example";
  text: string;
  label: string;
  clip?: AudioClip;
  exampleIndex?: number;
  playbackRate?: number;
  shortcut?: string;
  compact?: boolean;
  study?: "label" | "icon";
  preload?: boolean;
  onManual?: () => void;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [fallbackNote, setFallbackNote] = useState("");
  const [customRate, setCustomRate] = useState<number>();
  const { effective } = usePreferences(`deck:${deckId}`);
  const rate = customRate ?? playbackRate ?? effective.playbackRate;

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
  }, [rate]);

  useEffect(() => {
    const el = audioRef.current;
    return () => {
      el?.pause();
    };
  }, []);

  function speakFallback() {
    if (!("speechSynthesis" in window)) {
      setFallbackNote("La voz del dispositivo no está disponible.");
      return;
    }
    const voices = speechSynthesis.getVoices();
    const targetAccent = card.phonetics?.accent?.toLowerCase() ?? "en-us";
    const voice =
      voices.find(
        (v) => v.lang.toLowerCase() === targetAccent && v.localService,
      ) ??
      voices.find(
        (v) => v.lang.toLowerCase().startsWith("en") && v.localService,
      ) ??
      voices.find((v) => v.lang.toLowerCase().startsWith("en"));
    if (!voice) {
      setFallbackNote("El dispositivo no tiene una voz local en inglés.");
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = rate;
    speechSynthesis.cancel();
    speechSynthesis.speak(utterance);
    setFallbackNote(
      "Voz del navegador (respaldo sin los ajustes fonéticos de Kokoro).",
    );
  }

  async function toggleKokoro() {
    const el = audioRef.current;
    if (!el || !clip) return;
    if (playing) {
      el.pause();
      setPlaying(false);
      return;
    }
    setLoading(true);
    setFallbackNote("");
    try {
      if (study) {
        const shell = el.closest(".study-shell");
        shell?.querySelectorAll("audio").forEach((other) => {
          if (other !== el) other.pause();
        });
      }
      el.playbackRate = rate;
      el.currentTime = 0;
      await el.play();
      setPlaying(true);
    } catch {
      setFailed(true);
      speakFallback();
    } finally {
      setLoading(false);
    }
  }

  if (!clip || failed) {
    return (
      <div
        data-audio-role={role}
        className={
          study
            ? "study-audio"
            : compact
              ? "audio-chip-row compact"
              : "audio-chip-row"
        }
      >
        <button
          type="button"
          className="audio-btn fallback"
          onClick={() => {
            onManual?.();
            speakFallback();
          }}
          aria-label={`Reproducir ${label} con voz del dispositivo`}
        >
          <Volume2 size={15} />
          {study === "label" && <span>Escuchar</span>}
          {!study && <span>Voz del dispositivo · {label}</span>}
          {!study && shortcut && <kbd className="kbd">{shortcut}</kbd>}
        </button>
        {fallbackNote && (
          <small className="audio-note" role="status">
            {fallbackNote}
          </small>
        )}
        {!clip && card.mediaCheckpoint?.audio === false && (
          <small className="audio-note">Audio Kokoro pendiente</small>
        )}
      </div>
    );
  }

  return (
    <div
      data-audio-role={role}
      data-playing={playing || undefined}
      className={
        study
          ? "study-audio"
          : compact
            ? "audio-chip-row compact"
            : "audio-chip-row"
      }
    >
      <audio
        ref={audioRef}
        preload={preload ? "auto" : "none"}
        src={`/api/decks/${deckId}/media/${clip.assetKey}`}
        onEnded={() => setPlaying(false)}
        onPause={() => setPlaying(false)}
        onPlaying={() => setPlaying(true)}
        onError={() => {
          setPlaying(false);
          setLoading(false);
          setFailed(true);
        }}
      />
      <button
        type="button"
        className={`audio-btn ${playing ? "is-playing" : ""}`}
        onClick={() => {
          onManual?.();
          void toggleKokoro();
        }}
        disabled={loading}
        aria-pressed={playing}
        aria-label={`${playing ? "Pausar" : "Escuchar"} ${label}`}
      >
        <span className="audio-icon">
          {playing ? (
            <Pause size={14} fill="currentColor" />
          ) : (
            <Play size={14} fill="currentColor" />
          )}
        </span>
        {study === "label" && <span>{playing ? "Pausar" : "Escuchar"}</span>}
        {!study && (
          <>
            <span>
              {loading ? "Cargando…" : playing ? "Reproduciendo" : label}
            </span>
            <span className="audio-meta">
              {clip.locale === "en-GB" ? "UK" : "US"} · Kokoro
            </span>
            {shortcut && <kbd className="kbd">{shortcut}</kbd>}
          </>
        )}
      </button>
      {!study && !compact && (
        <div
          className="speed-pills"
          role="group"
          aria-label={`Velocidad de ${label}`}
        >
          {customRate !== undefined && (
            <button
              type="button"
              className="speed-pill"
              onClick={() => setCustomRate(undefined)}
            >
              Usar ajustes del mazo
            </button>
          )}
          {[0.8, 1, 1.2].map((value) => (
            <button
              key={value}
              type="button"
              className={`speed-pill ${rate === value ? "active" : ""}`}
              aria-pressed={rate === value}
              onClick={() => setCustomRate(value)}
            >
              {value === 1 ? "1×" : `${String(value).replace(".", ",")}×`}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
