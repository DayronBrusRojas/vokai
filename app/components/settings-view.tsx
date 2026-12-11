"use client";

import { useState } from "react";
import type { DeckSummary, VoiceId } from "../../src/domain/decks";
import { AgentManager } from "./agent-manager";
import { loadAudioSettings, saveAudioSettings } from "./maze-options";

export function SettingsView({ library }: { library: DeckSummary[] }) {
  const [audio, setAudio] = useState(loadAudioSettings);
  const [error, setError] = useState("");

  function updateAudio(next: typeof audio) {
    try {
      saveAudioSettings(next);
      setAudio(next);
      setError("");
    } catch {
      setError("El navegador no pudo guardar tus preferencias de audio.");
    }
  }

  return (
    <div className="settings-shell">
      <section className="heading">
        <h1>
          Ajustes<span className="dot">.</span>
        </h1>
        <p className="lead">
          Gestiona tus agentes y personaliza cómo escuchas las tarjetas.
        </p>
      </section>
      <AgentManager library={library} />
      <section
        className="panel agent-manager"
        aria-labelledby="audio-settings-title"
      >
        <div>
          <h2 id="audio-settings-title">Audio y pronunciación</h2>
          <p className="muted">
            Escucha la palabra, la oración original y el ejemplo. Kokoro usa la
            pronunciación del contexto.
          </p>
        </div>
        <div className="prefs-grid">
          <label>
            Voz para nuevos mazos
            <select
              value={audio.voice}
              onChange={(event) =>
                updateAudio({ ...audio, voice: event.target.value as VoiceId })
              }
            >
              <option value="af_heart">Estadounidense · Heart</option>
              <option value="am_michael">Estadounidense · Michael</option>
              <option value="bf_emma">Británica · Emma</option>
              <option value="bm_george">Británica · George</option>
            </select>
          </label>
          <label>
            Velocidad de estudio
            <select
              value={audio.rate}
              onChange={(event) =>
                updateAudio({ ...audio, rate: Number(event.target.value) })
              }
            >
              <option value={0.8}>0,8×</option>
              <option value={1}>1×</option>
              <option value={1.2}>1,2×</option>
            </select>
          </label>
        </div>
        <label className="audio-auto">
          <input
            type="checkbox"
            checked={audio.auto}
            onChange={(event) =>
              updateAudio({ ...audio, auto: event.target.checked })
            }
          />{" "}
          Reproducir audios al abrir una tarjeta
        </label>
        <div className="prefs-grid">
          <label className="audio-auto">
            <input
              type="checkbox"
              checked={audio.autoWord}
              onChange={(event) =>
                updateAudio({ ...audio, autoWord: event.target.checked })
              }
            />{" "}
            Escuchar la palabra
          </label>
          <label className="audio-auto">
            <input
              type="checkbox"
              checked={audio.autoSource}
              onChange={(event) =>
                updateAudio({ ...audio, autoSource: event.target.checked })
              }
            />{" "}
            Escuchar la oración original
          </label>
          <label>
            Pausa entre audios
            <select
              value={audio.pauseMs}
              onChange={(event) =>
                updateAudio({ ...audio, pauseMs: Number(event.target.value) })
              }
            >
              <option value={300}>300 ms</option>
              <option value={400}>400 ms</option>
              <option value={500}>500 ms</option>
            </select>
          </label>
        </div>
        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
      </section>
      <section
        className="panel agent-manager"
        aria-labelledby="visual-settings-title"
      >
        <div>
          <h2 id="visual-settings-title">Imágenes de estudio</h2>
          <p className="muted">
            Vokai busca imágenes reutilizables para conceptos concretos. El
            piloto de Antigravity tiene capacidad de texto. Puedes añadir una
            imagen a cualquier tarjeta desde el editor.
          </p>
        </div>
      </section>
    </div>
  );
}
