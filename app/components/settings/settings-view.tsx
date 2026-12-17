"use client";

import { useEffect, useRef, useState } from "react";
import type { DeckSummary, VoiceId } from "../../../src/domain/decks";
import { PronunciationDictionary } from "./pronunciation-dictionary";
import { AgentManager } from "../agents/agent-manager";
import { ContextEngineSettings } from "./context-engine-settings";
import { Pause, Play } from "lucide-react";
import { LearningSwitch, Segmented } from "../ui/learning-controls";
import { loadAudioSettings, saveAudioSettings } from "../study/maze-options";

const voices = [
  { id: "af_heart", name: "Heart", accent: "Estadounidense", initials: "US" },
  {
    id: "am_michael",
    name: "Michael",
    accent: "Estadounidense",
    initials: "US",
  },
  { id: "bf_emma", name: "Emma", accent: "Británica", initials: "UK" },
  { id: "bm_george", name: "George", accent: "Británica", initials: "UK" },
] as const;

export function SettingsView({ library }: { library: DeckSummary[] }) {
  const [audio, setAudio] = useState(loadAudioSettings);
  const [error, setError] = useState("");
  const [sample, setSample] = useState<{
    voice: VoiceId;
    state: "loading" | "playing";
  }>();
  const playback = useRef<HTMLAudioElement>(null);
  const attempt = useRef(0);
  useEffect(() => {
    const element = playback.current;
    return () => element?.pause();
  }, []);

  function updateAudio(next: typeof audio) {
    try {
      saveAudioSettings(next);
      setAudio(next);
      setError("");
    } catch {
      setError("El navegador no pudo guardar tus preferencias de audio.");
    }
  }

  async function play(voice: VoiceId) {
    const element = playback.current;
    if (!element) return;
    const current = ++attempt.current;
    element.pause();
    if (sample?.voice === voice) {
      element.removeAttribute("src");
      element.load();
      setSample(undefined);
      return;
    }
    setError("");
    setSample({ voice, state: "loading" });
    element.src = `/api/audio-sample?voice=${voice}`;
    try {
      await element.play();
      if (attempt.current === current) setSample({ voice, state: "playing" });
    } catch {
      if (attempt.current === current) {
        setSample(undefined);
        setError("La muestra de voz no se pudo reproducir. Puedes reintentar.");
      }
    }
  }

  return (
    <div className="settings-shell product-settings">
      <header className="heading">
        <h1>
          Tu forma de estudiar<span className="dot">.</span>
        </h1>
        <p className="lead">
          Elige cómo suenan tus tarjetas y cuándo quieres escucharlas.
        </p>
      </header>
      <section className="audio-studio" aria-labelledby="audio-settings-title">
        <header className="audio-studio-title">
          <div>
            <p className="product-eyebrow">Preferencias de audio</p>
            <h2 id="audio-settings-title">Voces y pronunciación</h2>
          </div>
          <p>
            La voz se aplica a los mazos nuevos. La velocidad y las pausas se
            aplican al estudiar tus mazos.
          </p>
        </header>
        <fieldset className="voice-list">
          <legend>Voz para nuevos mazos</legend>
          {voices.map((voice) => (
            <div
              className="voice-row"
              key={voice.id}
              data-selected={audio.voice === voice.id || undefined}
            >
              <label>
                <input
                  type="radio"
                  name="study-voice"
                  checked={audio.voice === voice.id}
                  onChange={() => updateAudio({ ...audio, voice: voice.id })}
                />
                <span className="voice-accent" aria-hidden="true">
                  {voice.initials}
                </span>
                <span>
                  <strong>{voice.name}</strong>
                  <small>Pronunciación {voice.accent.toLowerCase()}</small>
                </span>
                <i className="voice-selected" aria-hidden="true" />
              </label>
              <button
                className="secondary icon-btn"
                type="button"
                aria-label={
                  sample?.voice === voice.id
                    ? `Detener muestra de ${voice.name}`
                    : `Escuchar muestra de ${voice.name}`
                }
                onClick={() => void play(voice.id)}
              >
                {sample?.voice === voice.id ? (
                  <Pause size={14} fill="currentColor" />
                ) : (
                  <Play size={14} fill="currentColor" />
                )}
                <span>
                  {sample?.voice === voice.id
                    ? sample.state === "loading"
                      ? "Cargando…"
                      : "Detener"
                    : "Muestra"}
                </span>
              </button>
            </div>
          ))}
        </fieldset>
        <audio
          ref={playback}
          onEnded={() => setSample(undefined)}
          preload="none"
        />
        <div className="audio-studio-options">
          <Segmented
            label="Velocidad de reproducción"
            value={audio.rate}
            choices={[
              [0.8, "0,8×"],
              [1, "1×"],
              [1.2, "1,2×"],
            ]}
            onChange={(rate) => updateAudio({ ...audio, rate })}
          />
          <Segmented
            label="Pausa entre audios"
            value={audio.pauseMs}
            choices={[
              [300, "300 ms"],
              [400, "400 ms"],
              [500, "500 ms"],
            ]}
            onChange={(pauseMs) => updateAudio({ ...audio, pauseMs })}
          />
        </div>
        <div className="audio-studio-switches">
          <LearningSwitch
            checked={audio.auto}
            onChange={(auto) => updateAudio({ ...audio, auto })}
          >
            Reproducción automática
          </LearningSwitch>
          <LearningSwitch
            checked={audio.autoFront}
            disabled={!audio.auto}
            onChange={(autoFront) => updateAudio({ ...audio, autoFront })}
          >
            Escuchar al entrar en una tarjeta
          </LearningSwitch>
          <p className="product-eyebrow">Al mostrar la respuesta</p>
          <LearningSwitch
            checked={audio.autoWord}
            disabled={!audio.auto}
            onChange={(autoWord) => updateAudio({ ...audio, autoWord })}
          >
            Repetir la palabra
          </LearningSwitch>
          <LearningSwitch
            checked={audio.autoSource}
            disabled={!audio.auto}
            onChange={(autoSource) => updateAudio({ ...audio, autoSource })}
          >
            Escuchar la oración original
          </LearningSwitch>
          <LearningSwitch
            checked={audio.autoExample}
            disabled={!audio.auto}
            onChange={(autoExample) => updateAudio({ ...audio, autoExample })}
          >
            Escuchar el ejemplo de uso
          </LearningSwitch>
        </div>
        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
      </section>
      <PronunciationDictionary />
      <ContextEngineSettings />
      <AgentManager library={library} />
      <form method="post" action="/api/session">
        <button
          type="submit"
          className="secondary"
          name="action"
          value="logout"
        >
          Cerrar sesión
        </button>
      </form>
    </div>
  );
}
