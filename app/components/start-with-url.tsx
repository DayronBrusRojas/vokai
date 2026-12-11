"use client";

import { useRouter } from "next/navigation";
import type { FormEvent } from "react";

export function StartWithUrl() {
  const router = useRouter();
  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const url = String(
      new FormData(event.currentTarget).get("link") ?? "",
    ).trim();
    try {
      sessionStorage.setItem("vokai-start-url", url);
    } catch {
      // The destination still lets the learner enter a URL directly.
    }
    router.push("/aprender?modo=mazo");
  }
  return (
    <form className="landing-start" onSubmit={start}>
      <label className="visually-hidden" htmlFor="start-url">
        Enlace a tu lectura
      </label>
      <input
        id="start-url"
        name="link"
        type="url"
        placeholder="Pega el enlace de tu lectura"
        spellCheck={false}
        maxLength={2048}
        required
      />
      <button className="primary landing-primary" type="submit">
        Empezar a aprender <span aria-hidden="true">↗</span>
      </button>
    </form>
  );
}
