import { z } from "zod";
import { imageSchema, type ImageAsset } from "../domain/contracts.ts";
import type { ImageSearchProvider } from "../domain/providers.ts";
import { readProviderConfig } from "../storage/settings.ts";

const pixabaySchema = z.object({
  hits: z
    .array(
      z.object({
        pageURL: z.url({ protocol: /^https$/ }),
        webformatURL: z.url({ protocol: /^https$/ }).optional(),
        previewURL: z.url({ protocol: /^https$/ }).optional(),
        tags: z.string().optional(),
        user: z.string().min(1),
        imageWidth: z.number().int().positive().optional(),
        imageHeight: z.number().int().positive().optional(),
      }),
    )
    .default([]),
});

export function mapPixabayHits(raw: unknown): ImageAsset[] {
  const parsed = pixabaySchema.safeParse(raw);
  if (!parsed.success) return [];
  return parsed.data.hits.flatMap((hit) => {
    const imageUrl = hit.webformatURL || hit.previewURL;
    if (!imageUrl) return [];
    const tags = hit.tags?.trim() || "Pixabay image";
    const candidate = imageSchema.safeParse({
      source: "pixabay",
      originKind: "retrieved",
      sourceUrl: hit.pageURL,
      imageUrl,
      creator: hit.user,
      title: tags,
      license: "Pixabay Content License",
      licenseUrl: "https://pixabay.com/service/license-summary/",
      description: tags,
      width: hit.imageWidth,
      height: hit.imageHeight,
      retrievedAt: new Date().toISOString(),
    });
    return candidate.success ? [candidate.data] : [];
  });
}

export const pixabaySearch: ImageSearchProvider = {
  id: "pixabay",
  capabilities: ["imageSearch"],
  requiresApiKey: true,
  billingMode: "free-tier",
  async search(query, signal) {
    const config = await readProviderConfig();
    const apiKey = config.imageSearch.pixabayKey?.trim();
    if (!apiKey) return [];
    const endpoint = new URL("https://pixabay.com/api/");
    endpoint.searchParams.set("key", apiKey);
    endpoint.searchParams.set("q", query);
    endpoint.searchParams.set("image_type", "illustration");
    endpoint.searchParams.set("lang", "en");
    endpoint.searchParams.set("safesearch", "true");
    endpoint.searchParams.set("per_page", "8");
    const response = await fetch(endpoint, {
      headers: {
        "User-Agent": "Vokai/0.3 (language learning deck builder)",
      },
      signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
    });
    if (!response.ok) return [];
    return mapPixabayHits(await response.json());
  },
};
