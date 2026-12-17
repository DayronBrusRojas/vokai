"use client";

import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { ArrowUpRight } from "lucide-react";

export function StartWithUrl({ fieldId = "start-url" }: { fieldId?: string }) {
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
      <label className="visually-hidden" htmlFor={fieldId}>
        Enlace a tu lectura
      </label>
      <input
        id={fieldId}
        name="link"
        type="url"
        placeholder="Enlace de tu lectura"
        spellCheck={false}
        maxLength={2048}
        required
      />
      <button className="primary landing-primary" type="submit">
        Crear mi mazo{" "}
        <ArrowUpRight className="inline-icon" size="1em" aria-hidden />
      </button>
    </form>
  );
}
