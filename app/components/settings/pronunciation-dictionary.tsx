"use client";
import { useRef, useState } from "react";
import { Volume2 } from "lucide-react";
import type { Pronunciation } from "../../../src/domain/pronunciation";
import { request } from "../workspace/request";
import styles from "./pronunciation.module.css";

export function PronunciationDictionary() {
  const [matches, setMatches] = useState<Pronunciation[]>([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState("");
  async function play(url: string) {
    const player = audio.current;
    if (!player) return;
    player.pause();
    if (playing === url) {
      setPlaying("");
      return;
    }
    setPlaying(url);
    player.src = url;
    try {
      await player.play();
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return;
      setMessage("No se pudo reproducir el audio.");
      setPlaying("");
    }
  }
  return (
    <section
      className={"panel " + styles.dictionary}
      aria-labelledby="pronunciation-title"
    >
      <h2 id="pronunciation-title">Diccionario de pronunciación</h2>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const word = String(
            new FormData(event.currentTarget).get("word"),
          ).trim();
          if (!word || loading) return;
          audio.current?.pause();
          setPlaying("");
          setMatches([]);
          setMessage("");
          setLoading(true);
          try {
            const results = await request<Pronunciation[]>(
              "/api/pronunciation?" + new URLSearchParams({ word }),
            );
            setMatches(results);
            setMessage(
              results.length
                ? word
                : "No hay una pronunciación registrada para esa palabra.",
            );
          } catch {
            setMessage("No se pudo consultar el diccionario.");
          } finally {
            setLoading(false);
          }
        }}
      >
        <input
          name="word"
          required
          maxLength={80}
          aria-label="Palabra en inglés"
          placeholder="Palabra en inglés"
          autoCapitalize="none"
          spellCheck={false}
        />
        <button className="primary" disabled={loading}>
          {loading ? "Buscando…" : "Buscar"}
        </button>
      </form>
      <div role="status">{message}</div>
      {matches.map(({ ipa, spanishApprox, senseHint, audioUrl }) => (
        <div key={audioUrl} className={styles.row}>
          <div>
            <strong lang="en">{ipa}</strong> {senseHint}
            <br />
            <small>Aprox. en español · {spanishApprox}</small>
          </div>
          <button
            className="secondary"
            type="button"
            onClick={() => void play(audioUrl)}
            aria-label={(playing === audioUrl ? "Detener " : "Escuchar ") + ipa}
          >
            <Volume2 size={18} />
            {playing === audioUrl ? "Detener" : "Escuchar"}
          </button>
        </div>
      ))}
      <small>CMUdict · Inglés estadounidense</small>
      <audio ref={audio} onEnded={() => setPlaying("")} />
    </section>
  );
}
