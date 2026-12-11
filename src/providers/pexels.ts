import { z } from "zod";
import { imageSchema, type ImageAsset } from "../domain/contracts.ts";
import type { ImageSearchProvider } from "../domain/providers.ts";
import { readProviderConfig } from "../storage/settings.ts";

const pexelsSchema = z.object({
  photos: z
    .array(
      z.object({
        url: z.url({ protocol: /^https$/ }),
        photographer: z.string().min(1),
        alt: z.string().optional(),
        width: z.number().int().positive().optional(),
        height: z.number().int().positive().optional(),
        src: z.object({
          medium: z.url({ protocol: /^https$/ }).optional(),
          large: z.url({ protocol: /^https$/ }).optional(),
        }),
      }),
    )
    .default([]),
});

export function mapPexelsPhotos(raw: unknown): ImageAsset[] {
  const parsed = pexelsSchema.safeParse(raw);
  if (!parsed.success) return [];
  return parsed.data.photos.flatMap((photo) => {
    const imageUrl = photo.src.medium || photo.src.large;
    if (!imageUrl) return [];
    const candidate = imageSchema.safeParse({
      source: "pexels",
      originKind: "retrieved",
      sourceUrl: photo.url,
      imageUrl,
      creator: photo.photographer,
      title: photo.alt?.trim() || "Pexels photo",
      license: "Pexels License",
      licenseUrl: "https://www.pexels.com/license/",
      description: photo.alt?.trim() || undefined,
      width: photo.width,
      height: photo.height,
      retrievedAt: new Date().toISOString(),
    });
    return candidate.success ? [candidate.data] : [];
  });
}

export const pexelsSearch: ImageSearchProvider = {
  id: "pexels",
  capabilities: ["imageSearch"],
  requiresApiKey: true,
  billingMode: "free-tier",
  async search(query, signal) {
    const config = await readProviderConfig();
    const apiKey = config.imageSearch.pexelsKey?.trim();
    if (!apiKey) return [];
    const endpoint = new URL("https://api.pexels.com/v1/search");
    endpoint.searchParams.set("query", query);
    endpoint.searchParams.set("per_page", "8");
    const response = await fetch(endpoint, {
      headers: {
        Authorization: apiKey,
        "User-Agent": "Vokai/0.3 (language learning deck builder)",
      },
      signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
    });
    if (!response.ok) return [];
    return mapPexelsPhotos(await response.json());
  },
};
