"use client";

import { LearningSwitch, Segmented } from "../../ui/learning-controls";
import { usePreferences } from "../../../../src/modules/preferences";
import {
  playbackKeys,
  type DeckPreferences,
} from "../../../../src/modules/preferences/policy";

export type StudyPrefs = Omit<
  DeckPreferences,
  "order" | "newLimit" | "reviewLimit"
>;

const TOGGLES = [
  ["showIpa", "Mostrar IPA"],
  ["showSpanishApprox", "Aproximación en español en información adicional"],
  ["showTranslation", "Abrir las traducciones automáticamente"],
  ["showEnglishDefinition", "Mostrar la definición en inglés"],
  ["showSentence", "Mostrar la oración original"],
  ["contextHint", "Usar la oración como pista en el anverso"],
  ["showExample", "Mostrar el ejemplo"],
  ["showIrregular", "Mostrar las formas irregulares"],
  ["showAdvanced", "Abrir información adicional"],
  ["autoAudio", "Reproducción automática"],
  ["autoFront", "Escuchar al entrar en la tarjeta"],
  ["autoWord", "Escuchar la palabra al revelar"],
  ["autoSource", "Escuchar la oración al revelar"],
  ["autoExample", "Escuchar el ejemplo al revelar"],
] as const;

export function StudyPrefsPanel({ deckId }: { deckId: string }) {
  const {
    effective: prefs,
    explicit,
    update,
  } = usePreferences(`deck:${deckId}`);
  function onChange<K extends keyof StudyPrefs>(key: K, value: StudyPrefs[K]) {
    void update({ [key]: value });
  }
  const names = {
    playbackRate: "Velocidad",
    audioPauseMs: "Pausa",
    autoAudio: "Reproducción automática",
    autoFront: "Anverso",
    autoWord: "Palabra",
    autoSource: "Oración",
    autoExample: "Ejemplo",
  };
  return (
    <section className="panel study-prefs" aria-label="Preferencias de estudio">
      <h3>Preferencias de este mazo</h3>
      {playbackKeys
        .filter((key) => explicit[key] !== undefined)
        .map((key) => (
          <button
            key={key}
            className="secondary"
            type="button"
            onClick={() => void update({ [key]: null })}
          >
            {names[key]} · Usar Ajustes
          </button>
        ))}
      <div className="prefs-grid">
        <Segmented
          label="Imagen conceptual"
          choices={[
            ["back", "Reverso"],
            ["front", "Como pista"],
            ["hidden", "Oculta"],
          ]}
          value={prefs.imagePosition}
          onChange={(position) => onChange("imagePosition", position)}
        />
        <Segmented
          label="Velocidad de audio"
          choices={[
            [0.8, "0,8×"],
            [1, "1×"],
            [1.2, "1,2×"],
          ]}
          value={prefs.playbackRate}
          onChange={(rate) => onChange("playbackRate", rate)}
        />
        <Segmented
          label="Pausa entre audios"
          choices={[
            [300, "300 ms"],
            [400, "400 ms"],
            [500, "500 ms"],
          ]}
          value={prefs.audioPauseMs}
          onChange={(pause) => onChange("audioPauseMs", pause)}
        />
      </div>
      <div className="prefs-toggles">
        {TOGGLES.map(([key, label]) => (
          <LearningSwitch
            key={key}
            checked={prefs[key]}
            onChange={(checked) => onChange(key, checked)}
          >
            {label}
          </LearningSwitch>
        ))}
      </div>
    </section>
  );
}
