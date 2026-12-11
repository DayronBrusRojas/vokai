"use client";

import { useEffect, useState } from "react";
import { voiceIdSchema, type VoiceId } from "../../src/domain/decks";

const audioDefaults = {
  voice: "af_heart" as VoiceId,
  rate: 1,
  auto: true,
  autoWord: true,
  autoSource: true,
  pauseMs: 400,
};
export function loadAudioSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem("vokai-audio") ?? "{}");
    const voice = voiceIdSchema.safeParse(saved.voice);
    return {
      voice: voice.success ? voice.data : audioDefaults.voice,
      rate: [0.8, 1, 1.2].includes(saved.rate)
        ? Number(saved.rate)
        : audioDefaults.rate,
      auto: typeof saved.auto === "boolean" ? saved.auto : audioDefaults.auto,
      autoWord: saved.autoWord !== false,
      autoSource: saved.autoSource !== false,
      pauseMs: [300, 400, 500].includes(saved.pauseMs)
        ? Number(saved.pauseMs)
        : audioDefaults.pauseMs,
    };
  } catch {
    return audioDefaults;
  }
}

export function saveAudioSettings(
  settings: ReturnType<typeof loadAudioSettings>,
) {
  localStorage.setItem("vokai-audio", JSON.stringify(settings));
}

export interface StudyOptions {
  newLimit: number;
  reviewLimit: number;
  order: "deck" | "new" | "review";
  autoAudio: boolean;
}

const defaults: StudyOptions = {
  newLimit: 20,
  reviewLimit: 200,
  order: "deck",
  autoAudio: false,
};

export function loadStudyOptions(id: string): StudyOptions {
  try {
    return {
      ...defaults,
      ...JSON.parse(localStorage.getItem(`vokai-deck-options:${id}`) ?? "{}"),
    };
  } catch {
    return defaults;
  }
}

export function MazoOptions({
  id,
  total,
  onPractice,
}: {
  id: string;
  total: number;
  onPractice: (count: number) => void;
}) {
  const [options, setOptions] = useState(defaults);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setOptions(loadStudyOptions(id)), 0);
    return () => clearTimeout(timer);
  }, [id]);

  return (
    <>
      <details className="mazo-options">
        <summary>Opciones de estudio</summary>
        <form
          className="learning-form"
          onSubmit={(event) => {
            event.preventDefault();
            localStorage.setItem(
              `vokai-deck-options:${id}`,
              JSON.stringify(options),
            );
            setSaved(true);
          }}
          onChange={() => setSaved(false)}
        >
          <label>
            Nuevas por día
            <input
              type="number"
              min={0}
              max={10000}
              required
              value={options.newLimit}
              onChange={(event) =>
                setOptions({ ...options, newLimit: Number(event.target.value) })
              }
            />
          </label>
          <label>
            Repasos programados por día
            <input
              type="number"
              min={0}
              max={10000}
              required
              value={options.reviewLimit}
              onChange={(event) =>
                setOptions({
                  ...options,
                  reviewLimit: Number(event.target.value),
                })
              }
            />
          </label>
          <label>
            Orden
            <select
              value={options.order}
              onChange={(event) =>
                setOptions({
                  ...options,
                  order: event.target.value as StudyOptions["order"],
                })
              }
            >
              <option value="deck">Orden del mazo</option>
              <option value="new">Nuevas primero</option>
              <option value="review">Repasos primero</option>
            </select>
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={options.autoAudio}
              onChange={(event) =>
                setOptions({ ...options, autoAudio: event.target.checked })
              }
            />{" "}
            Reproducir audio de la palabra al entrar en la tarjeta
          </label>
          <button className="secondary">Guardar preferencias</button>
          {saved && (
            <p role="status">Preferencias guardadas en este navegador.</p>
          )}
        </form>
      </details>
      {total > 0 && (
        <details className="mazo-options">
          <summary>Estudio personalizado</summary>
          <form
            className="learning-form"
            onSubmit={(event) => {
              event.preventDefault();
              onPractice(
                Number(new FormData(event.currentTarget).get("count")),
              );
            }}
          >
            <label>
              Tarjetas
              <input
                name="count"
                type="number"
                min={1}
                max={total}
                required
                defaultValue={Math.min(total, 10)}
              />
            </label>
            <p className="muted">
              Práctica adicional. El calendario y las fechas programadas siguen
              igual.
            </p>
            <button className="secondary">Comenzar práctica</button>
          </form>
        </details>
      )}
    </>
  );
}
