import { z } from "zod";
import { imageSchema, type ImageAsset } from "../domain/contracts.ts";
import type { ImageSearchProvider } from "../domain/providers.ts";

const responseSchema = z.object({
  query: z
    .object({
      pages: z.record(
        z.string(),
        z.object({
          title: z.string(),
          index: z.number().optional(),
          categories: z.array(z.object({ title: z.string() })).optional(),
          imageinfo: z
            .array(
              z.object({
                mime: z.string().optional(),
                width: z.number().optional(),
                height: z.number().optional(),
                thumburl: z.url({ protocol: /^https$/ }).optional(),
                descriptionurl: z.url({ protocol: /^https$/ }),
                extmetadata: z.object({
                  LicenseShortName: z.object({ value: z.string() }).optional(),
                  Artist: z.object({ value: z.string() }).optional(),
                  LicenseUrl: z.object({ value: z.string() }).optional(),
                  ImageDescription: z.object({ value: z.string() }).optional(),
                  ObjectName: z.object({ value: z.string() }).optional(),
                  Categories: z.object({ value: z.string() }).optional(),
                }),
              }),
            )
            .optional(),
        }),
      ),
    })
    .optional(),
});

export const ALLOWED_COMMONS_LICENSES = new Set([
  "CC0",
  "Public domain",
  "CC BY 2.0",
  "CC BY 3.0",
  "CC BY 4.0",
  "CC BY-SA 2.0",
  "CC BY-SA 3.0",
  "CC BY-SA 4.0",
]);

function stripHtml(raw?: string) {
  return raw
    ? raw
        .replace(/<[^>]*>/g, " ")
        .replace(/\s+/g, " ")
        .trim()
    : "";
}

export function mapCommonsPages(
  pages: z.infer<typeof responseSchema>["query"],
): ImageAsset[] {
  const ordered = Object.values(pages?.pages ?? {}).sort(
    (a, b) => (a.index ?? 0) - (b.index ?? 0),
  );
  return ordered.flatMap(({ title, categories, imageinfo }) => {
    const info = imageinfo?.[0];
    if (
      !info?.thumburl ||
      !["image/jpeg", "image/png", "image/webp"].includes(info.mime ?? "")
    ) {
      return [];
    }
    if ((info.width ?? 0) < 120 || (info.height ?? 0) < 120) return [];
    const {
      LicenseShortName,
      Artist,
      LicenseUrl,
      ImageDescription,
      ObjectName,
      Categories,
    } = info.extmetadata;
    const license = LicenseShortName?.value;
    if (!license || !ALLOWED_COMMONS_LICENSES.has(license)) return [];
    const creator =
      stripHtml(Artist?.value) ||
      (license === "Public domain" || license === "CC0"
        ? "Wikimedia Commons"
        : "");
    if (
      !creator ||
      (!LicenseUrl && license !== "Public domain" && license !== "CC0")
    ) {
      return [];
    }

    const descriptionParts = [
      stripHtml(ObjectName?.value),
      stripHtml(ImageDescription?.value),
    ]
      .filter(Boolean)
      .join(" — ")
      .slice(0, 480);

    const mergedCategories = [
      ...(categories?.map((c) => c.title.replace(/^Category:/, "")) ?? []),
      ...(Categories?.value
        ? Categories.value
            .split("|")
            .map((c) => c.trim())
            .filter(Boolean)
        : []),
    ].slice(0, 16);

    const asset = imageSchema.safeParse({
      source: "commons",
      sourceUrl: info.descriptionurl,
      imageUrl: info.thumburl,
      title,
      creator,
      license,
      licenseUrl: LicenseUrl?.value,
      description: descriptionParts || undefined,
      categories: mergedCategories.length ? mergedCategories : undefined,
      width: info.width,
      height: info.height,
      retrievedAt: new Date().toISOString(),
    });
    return asset.success ? [asset.data] : [];
  });
}

export const commonsSearch: ImageSearchProvider = {
  id: "wikimedia-commons",
  capabilities: ["imageSearch"],
  requiresApiKey: false,
  billingMode: "free-tier",
  async search(query, signal) {
    const cleanQuery = query.trim();
    if (!cleanQuery) return [];
    const searchExpr = /\bfiletype:/i.test(cleanQuery)
      ? cleanQuery
      : `${cleanQuery} filetype:bitmap`;
    const endpoint = new URL("https://commons.wikimedia.org/w/api.php");
    endpoint.search = new URLSearchParams({
      action: "query",
      generator: "search",
      gsrnamespace: "6",
      gsrsearch: searchExpr,
      gsrlimit: "10",
      prop: "imageinfo|categories",
      cllimit: "12",
      iiprop: "url|mime|size|extmetadata",
      iiurlwidth: "500",
      format: "json",
    }).toString();

    const response = await fetch(endpoint, {
      signal,
      headers: {
        "User-Agent": "Vokai/0.3 (https://github.com/DayronBrusRojas/vokai)",
      },
    });
    if (!response.ok) {
      throw new Error("Commons search failed with HTTP " + response.status);
    }
    const { query: result } = responseSchema.parse(await response.json());
    return mapCommonsPages(result);
  },
};
