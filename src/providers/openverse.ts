import { z } from "zod";
import { imageSchema } from "../domain/contracts.ts";
import type { ImageSearchProvider } from "../domain/providers.ts";

const openverseResponseSchema = z.object({
  results: z.array(
    z.object({
      title: z.string().nullable().optional(),
      url: z
        .url({ protocol: /^https$/ })
        .nullable()
        .optional(),
      thumbnail: z
        .url({ protocol: /^https$/ })
        .nullable()
        .optional(),
      foreign_landing_url: z
        .url({ protocol: /^https$/ })
        .nullable()
        .optional(),
      creator: z.string().nullable().optional(),
      license: z.string().nullable().optional(),
      license_version: z.string().nullable().optional(),
      license_url: z
        .url({ protocol: /^https?$/ })
        .nullable()
        .optional(),
      mature: z.boolean().optional(),
      width: z.number().nullable().optional(),
      height: z.number().nullable().optional(),
      category: z.string().nullable().optional(),
      tags: z
        .array(z.object({ name: z.string() }))
        .nullable()
        .optional(),
    }),
  ),
});

const ALLOWED_OPENVERSE_LICENSES: Record<string, string> = {
  cc0: "CC0",
  pdm: "Public domain",
  by: "CC BY",
  "by-sa": "CC BY-SA",
};

let openverseCooldownUntil = 0;

export const openverseSearch: ImageSearchProvider = {
  id: "openverse",
  capabilities: ["imageSearch"],
  requiresApiKey: false,
  billingMode: "free-tier",
  async search(query, signal) {
    if (Date.now() < openverseCooldownUntil) return [];
    const cleanQuery = query.trim();
    if (!cleanQuery) return [];
    const endpoint = new URL("https://api.openverse.org/v1/images/");
    endpoint.search = new URLSearchParams({
      q: cleanQuery,
      mature: "false",
      page_size: "10",
    }).toString();

    let response: Response;
    try {
      response = await fetch(endpoint, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(3500)]),
        headers: {
          "User-Agent": "Vokai/0.3 (https://github.com/DayronBrusRojas/vokai)",
        },
      });
    } catch (error) {
      if (!signal.aborted) openverseCooldownUntil = Date.now() + 60_000;
      throw error;
    }
    if (!response.ok) {
      if (response.status >= 500 || response.status === 429) {
        openverseCooldownUntil = Date.now() + 60_000;
      }
      throw new Error("Openverse search failed with HTTP " + response.status);
    }

    const parsed = openverseResponseSchema.parse(await response.json());
    const now = new Date().toISOString();

    return parsed.results.flatMap((item) => {
      if (item.mature) return [];
      const licKey = (item.license ?? "").toLowerCase();
      const baseLic = ALLOWED_OPENVERSE_LICENSES[licKey];
      if (!baseLic) return [];
      const license =
        licKey === "cc0" || licKey === "pdm"
          ? baseLic
          : `${baseLic} ${item.license_version || "4.0"}`;
      const imageUrl = item.thumbnail || item.url;
      const sourceUrl = item.foreign_landing_url || imageUrl;
      if (!imageUrl || !sourceUrl) return [];
      const creator = item.creator?.trim() || "Openverse contributor";
      const title = item.title?.trim() || cleanQuery;
      const tags = (item.tags ?? [])
        .map((tag) => tag.name.trim())
        .filter(Boolean)
        .slice(0, 12);

      const asset = imageSchema.safeParse({
        source: "openverse",
        sourceUrl,
        imageUrl,
        title,
        creator,
        license,
        licenseUrl: item.license_url ?? undefined,
        description: tags.length
          ? tags.join(", ")
          : (item.category ?? undefined),
        categories: tags.length ? tags : undefined,
        width:
          item.width && item.width > 0 ? Math.round(item.width) : undefined,
        height:
          item.height && item.height > 0 ? Math.round(item.height) : undefined,
        retrievedAt: now,
      });
      return asset.success ? [asset.data] : [];
    });
  },
};
