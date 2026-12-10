import { z } from "zod";
import { imageSchema } from "../domain/contracts.ts";
import type { ImageSearchProvider } from "../domain/providers.ts";

const responseSchema = z.object({
  query: z
    .object({
      pages: z.record(
        z.string(),
        z.object({
          title: z.string(),
          index: z.number().optional(),
          imageinfo: z
            .array(
              z.object({
                mime: z.string().optional(),
                thumburl: z.url({ protocol: /^https$/ }).optional(),
                descriptionurl: z.url({ protocol: /^https$/ }),
                extmetadata: z.object({
                  LicenseShortName: z.object({ value: z.string() }).optional(),
                  Artist: z.object({ value: z.string() }).optional(),
                  LicenseUrl: z.object({ value: z.string() }).optional(),
                }),
              }),
            )
            .optional(),
        }),
      ),
    })
    .optional(),
});
const allowedLicenses = new Set([
  "CC0",
  "Public domain",
  "CC BY 3.0",
  "CC BY 4.0",
  "CC BY-SA 3.0",
  "CC BY-SA 4.0",
]);

export const commonsSearch: ImageSearchProvider = {
  id: "wikimedia-commons",
  capabilities: ["imageSearch"],
  requiresApiKey: false,
  billingMode: "free-tier",
  async search(query, signal) {
    const endpoint = new URL("https://commons.wikimedia.org/w/api.php");
    endpoint.search = new URLSearchParams({
      action: "query",
      generator: "search",
      gsrnamespace: "6",
      gsrsearch: query,
      gsrlimit: "8",
      prop: "imageinfo",
      iiprop: "url|mime|extmetadata",
      iiurlwidth: "500",
      format: "json",
    }).toString();
    const response = await fetch(endpoint, {
      signal,
      headers: {
        "User-Agent":
          "Lemavela/0.1 (https://github.com/DayronBrusRojas/lemavela)",
      },
    });
    if (!response.ok)
      throw new Error("Commons search failed with HTTP " + response.status);
    const { query: result } = responseSchema.parse(await response.json());
    const pages = Object.values(result?.pages ?? {}).sort(
      (a, b) => (a.index ?? 0) - (b.index ?? 0),
    );
    return pages.flatMap(({ title, imageinfo }) => {
      const info = imageinfo?.[0];
      if (
        !info?.thumburl ||
        !["image/jpeg", "image/png", "image/webp"].includes(info.mime ?? "")
      )
        return [];
      const { LicenseShortName, Artist, LicenseUrl } = info.extmetadata;
      const license = LicenseShortName?.value;
      if (!license || !allowedLicenses.has(license)) return [];
      const creator = Artist?.value.replace(/<[^>]*>/g, "").trim();
      if (!creator || (!LicenseUrl && license !== "Public domain")) return [];
      const asset = imageSchema.safeParse({
        source: "commons",
        sourceUrl: info.descriptionurl,
        imageUrl: info.thumburl,
        title,
        creator,
        license,
        licenseUrl: LicenseUrl?.value,
        retrievedAt: new Date().toISOString(),
      });
      return asset.success ? [asset.data] : [];
    });
  },
};
