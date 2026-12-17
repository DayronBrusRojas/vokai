"use client";

import { LearningSwitch, Segmented } from "../../ui/learning-controls";
import { loadAudioSettings } from "../maze-options";

export interface StudyPrefs {
  imagePosition: "front" | "back" | "hidden";
  showIpa: boolean;
  showSpanishApprox: boolean;
  showSentence: boolean;
  contextHint: boolean;
  showExample: boolean;
  showEnglishDefinition: boolean;
  showIrregular: boolean;
  showAdvanced: boolean;
  autoAudio: boolean;
  autoWord: boolean;
  autoSource: boolean;
  autoExample: boolean;
  autoFront: boolean;
  audioPauseMs: number;
  showTranslation: boolean;
  playbackRate: number;
}

export const DEFAULT_PREFS: StudyPrefs = {
  imagePosition: "back",
  showIpa: true,
  showSpanishApprox: false,
  showSentence: true,
  contextHint: false,
  showExample: true,
  showEnglishDefinition: false,
  showIrregular: true,
  showAdvanced: false,
  autoAudio: true,
  autoWord: true,
  autoSource: true,
  autoExample: true,
  autoFront: true,
  audioPauseMs: 400,
  showTranslation: true,
  playbackRate: 1,
};

export function loadStudyPrefs(deckId: string): StudyPrefs {
  try {
    const saved = localStorage.getItem(`vokai-study-prefs:${deckId}`);
    const audio = loadAudioSettings();
    return {
      ...DEFAULT_PREFS,
      ...JSON.parse(saved ?? "{}"),
      playbackRate: audio.rate,
      autoAudio: audio.auto,
      autoFront: audio.autoFront,
      autoWord: audio.autoWord,
      autoSource: audio.autoSource,
      autoExample: audio.autoExample,
      audioPauseMs: audio.pauseMs,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveStudyPrefs(deckId: string, prefs: StudyPrefs) {
  try {
    localStorage.setItem(`vokai-study-prefs:${deckId}`, JSON.stringify(prefs));
  } catch {
    // Preferences still apply for this session.
  }
}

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

export function StudyPrefsPanel({
  prefs,
  onChange,
}: {
  prefs: StudyPrefs;
  onChange: <K extends keyof StudyPrefs>(key: K, value: StudyPrefs[K]) => void;
}) {
  return (
    <section className="panel study-prefs" aria-label="Preferencias de estudio">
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
