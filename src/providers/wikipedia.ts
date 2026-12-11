import { z } from "zod";
import type { ImageSearchProvider } from "../domain/providers.ts";
import { mapCommonsPages } from "./commons.ts";

const wikiSearchSchema = z.object({
  query: z
    .object({
      pages: z.record(
        z.string(),
        z.object({
          title: z.string(),
          index: z.number().optional(),
          pageimage: z.string().optional(),
          extract: z.string().optional(),
        }),
      ),
    })
    .optional(),
});

const commonsLookupSchema = z.object({
  query: z
    .object({
      pages: z.record(z.string(), z.any()),
    })
    .optional(),
});

export const wikipediaImageSearch: ImageSearchProvider = {
  id: "wikipedia-pageimages",
  capabilities: ["imageSearch"],
  requiresApiKey: false,
  billingMode: "free-tier",
  async search(query, signal) {
    const cleanQuery = query.trim();
    if (!cleanQuery) return [];
    const wikiUrl = new URL("https://en.wikipedia.org/w/api.php");
    wikiUrl.search = new URLSearchParams({
      action: "query",
      generator: "search",
      gsrsearch: cleanQuery,
      gsrlimit: "4",
      prop: "pageimages|extracts",
      piprop: "name",
      exintro: "1",
      explaintext: "1",
      exsentences: "2",
      format: "json",
    }).toString();

    const wikiReply = await fetch(wikiUrl, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(7000)]),
      headers: {
        "User-Agent": "Vokai/0.3 (https://github.com/DayronBrusRojas/vokai)",
      },
    });
    if (!wikiReply.ok) return [];
    const wikiData = wikiSearchSchema.parse(await wikiReply.json());
    const pages = Object.values(wikiData.query?.pages ?? {})
      .filter((page) => Boolean(page.pageimage))
      .sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    if (!pages.length) return [];

    const titles = pages.map((page) => `File:${page.pageimage}`);
    const commonsUrl = new URL("https://commons.wikimedia.org/w/api.php");
    commonsUrl.search = new URLSearchParams({
      action: "query",
      titles: titles.join("|"),
      prop: "imageinfo|categories",
      cllimit: "12",
      iiprop: "url|mime|size|extmetadata",
      iiurlwidth: "500",
      format: "json",
    }).toString();

    const commonsReply = await fetch(commonsUrl, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(7000)]),
      headers: {
        "User-Agent": "Vokai/0.3 (https://github.com/DayronBrusRojas/vokai)",
      },
    });
    if (!commonsReply.ok) return [];
    const commonsData = commonsLookupSchema.parse(await commonsReply.json());
    const assets = mapCommonsPages(commonsData.query as never);
    return assets.map((asset) => {
      const matchedPage = pages.find((page) =>
        asset.title
          .toLowerCase()
          .includes((page.pageimage ?? "").replace(/_/g, " ").toLowerCase()),
      );
      return {
        ...asset,
        source: "wikipedia" as const,
        description: [asset.description, matchedPage?.title]
          .filter(Boolean)
          .join(" · ")
          .slice(0, 480),
      };
    });
  },
};
