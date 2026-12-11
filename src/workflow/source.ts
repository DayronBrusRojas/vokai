import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import type { DeckInput } from "../domain/decks.ts";
import { fetchPublicHttps } from "../http/public-fetch.ts";

export async function extractSource(
  source: DeckInput["source"],
  signal: AbortSignal,
): Promise<{ text: string; title: string | null; sourceUrl: string | null }> {
  if (source.kind === "text") {
    return { text: source.text, title: null, sourceUrl: null };
  }

  const url = new URL(source.url);
  if (process.env.VOKAI_STRICT_ARTICLE_HOSTS === "1") {
    const allowed = (process.env.VOKAI_ARTICLE_HOSTS ?? "")
      .split(",")
      .map((part) => part.trim().toLowerCase())
      .filter(Boolean);
    if (!allowed.includes(url.hostname.toLowerCase())) {
      throw new Error(
        "Ese sitio no está habilitado. Pega el texto del artículo.",
      );
    }
  }

  let downloaded;
  try {
    downloaded = await fetchPublicHttps(source.url, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
      maxBytes: 1_500_000,
      maxRedirects: 3,
      allowedContentTypes: /^(text\/html|application\/xhtml\+xml|text\/plain)$/,
      ...(process.env.VOKAI_STRICT_ARTICLE_HOSTS === "1"
        ? {
            allowedHosts: (process.env.VOKAI_ARTICLE_HOSTS ?? "")
              .split(",")
              .map((host) => host.trim().toLowerCase())
              .filter(Boolean),
          }
        : {}),
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : "";
    if (
      detail.includes("no están permitidas") ||
      detail.includes("Solo se admiten") ||
      detail.includes("destino público seguro")
    ) {
      throw new Error(
        "Ese sitio no está habilitado por seguridad (solo URLs públicas HTTPS). Pega el texto del artículo.",
      );
    }
    throw new Error(
      "No pudimos leer el artículo desde esa URL (puede requerir acceso o estar bloqueada). Puedes pegar su texto.",
    );
  }

  const rawText = Buffer.from(downloaded.bytes).toString("utf8");
  if (downloaded.contentType === "text/plain") {
    const cleaned = rawText
      .replace(/\r\n?/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
      .slice(0, 7000);
    if (cleaned.length < 20) {
      throw new Error("No encontramos texto suficiente en esa dirección.");
    }
    return { text: cleaned, title: null, sourceUrl: downloaded.url };
  }

  const { document } = parseHTML(rawText);
  const article = new Readability(document, {
    maxElemsToParse: 20_000,
  }).parse();
  const text = article?.textContent
    ?.replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, 7000);
  if (!text || text.length < 20) {
    throw new Error(
      "No encontramos texto legible suficiente en el artículo. Puedes pegar el fragmento directamente.",
    );
  }
  return {
    text,
    title: article?.title?.trim().slice(0, 100) || null,
    sourceUrl: downloaded.url,
  };
}
