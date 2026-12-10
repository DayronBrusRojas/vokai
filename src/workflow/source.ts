import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import type { DeckInput } from "../domain/decks.ts";

export async function extractSource(
  source: DeckInput["source"],
  signal: AbortSignal,
) {
  if (source.kind === "text") return { text: source.text, sourceUrl: null };
  const url = new URL(source.url);
  const allowed = (process.env.VOKAI_ARTICLE_HOSTS ?? "")
    .split(",")
    .map((part) => part.trim().toLowerCase());
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    !allowed.includes(url.hostname)
  ) {
    throw new Error(
      "Ese sitio no está habilitado. Pega el texto del artículo.",
    );
  }
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
    redirect: "error",
    headers: {
      "User-Agent": "Vokai/0.2 (https://github.com/DayronBrusRojas/vokai)",
    },
  });
  if (
    !response.ok ||
    !response.headers.get("content-type")?.includes("text/html") ||
    !response.body
  ) {
    throw new Error("No pudimos leer el artículo. Puedes pegar su texto.");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 1_000_000)
        throw new Error("El artículo supera el límite de descarga.");
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  const { document } = parseHTML(Buffer.concat(chunks).toString("utf8"));
  const article = new Readability(document, {
    maxElemsToParse: 15_000,
  }).parse();
  const text = article?.textContent?.replace(/\s+/g, " ").trim().slice(0, 7000);
  if (!text || text.length < 20)
    throw new Error("No encontramos texto suficiente en el artículo.");
  return { text, sourceUrl: url.href };
}
