"use client";

import { useEffect, useRef, useState } from "react";
import type { DeckSummary, VoiceId } from "../../../src/domain/decks";
import { PronunciationDictionary } from "./pronunciation-dictionary";
import { AgentManager } from "../../../src/modules/agent-connections";
import { AgentUsageHistory } from "../agents/generation-usage";
import { ContextEngineSettings } from "./context-engine-settings";
import { Pause, Play } from "lucide-react";
import { LearningSwitch, Segmented } from "../ui/learning-controls";
import {
  usePreferences,
  RestoreSettings,
} from "../../../src/modules/preferences";
import { SelectMenu } from "../ui/select-menu";
import {
  englishVoices,
  spanishVoices,
} from "../../../src/modules/preferences/policy";

export function SettingsView({ library }: { library: DeckSummary[] }) {
  const { effective: audio, update: updateAudio } = usePreferences();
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
        <p className="lead">Voces de lectura y reproducción de tarjetas.</p>
      </header>
      <section className="audio-studio" aria-labelledby="audio-settings-title">
        <header className="audio-studio-title">
          <div>
            <p className="product-eyebrow">Preferencias de audio</p>
            <h2 id="audio-settings-title">Voces y pronunciación</h2>
          </div>
          <p>Los audios guardados conservan su voz.</p>
        </header>
        <fieldset className="voice-list">
          <legend>Voz en inglés · lector y mazos nuevos</legend>
          {englishVoices.map((voice) => (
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
                  onChange={() => updateAudio({ voice: voice.id })}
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
        <SelectMenu
          label="Voz del audiolibro en español"
          value={audio.voiceEs}
          options={[...spanishVoices]}
          onChange={(voiceEs) => void updateAudio({ voiceEs })}
        />
        <RestoreSettings />
        <div className="audio-studio-options">
          <Segmented
            label="Reproducción de tarjetas"
            value={audio.playbackRate}
            choices={[
              [0.8, "0,8×"],
              [1, "1×"],
              [1.2, "1,2×"],
            ]}
            onChange={(rate) => updateAudio({ playbackRate: rate })}
          />
          <Segmented
            label="Pausa entre audios"
            value={audio.audioPauseMs}
            choices={[
              [300, "300 ms"],
              [400, "400 ms"],
              [500, "500 ms"],
            ]}
            onChange={(pauseMs) => updateAudio({ audioPauseMs: pauseMs })}
          />
        </div>
        <div className="audio-studio-switches">
          <LearningSwitch
            checked={audio.autoAudio}
            onChange={(auto) => updateAudio({ autoAudio: auto })}
          >
            Reproducción automática
          </LearningSwitch>
          <LearningSwitch
            checked={audio.autoFront}
            disabled={!audio.autoAudio}
            onChange={(autoFront) => updateAudio({ autoFront })}
          >
            Escuchar al entrar en una tarjeta
          </LearningSwitch>
          <p className="product-eyebrow">Al mostrar la respuesta</p>
          <LearningSwitch
            checked={audio.autoWord}
            disabled={!audio.autoAudio}
            onChange={(autoWord) => updateAudio({ autoWord })}
          >
            Repetir la palabra
          </LearningSwitch>
          <LearningSwitch
            checked={audio.autoSource}
            disabled={!audio.autoAudio}
            onChange={(autoSource) => updateAudio({ autoSource })}
          >
            Escuchar la oración original
          </LearningSwitch>
          <LearningSwitch
            checked={audio.autoExample}
            disabled={!audio.autoAudio}
            onChange={(autoExample) => updateAudio({ autoExample })}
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
      <AgentManager>
        <AgentUsageHistory library={library} />
      </AgentManager>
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
