import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";

const stockSchema = z.object({
  imageSearch: z
    .object({
      pexelsKey: z.string().max(300).optional(),
      pixabayKey: z.string().max(300).optional(),
    })
    .optional(),
});

/** Read existing server-side stock search keys so configured sources continue to work. */
export async function readStockSearchKeys() {
  let saved: z.infer<typeof stockSchema> | undefined;
  try {
    const path = resolve(
      process.env.APP_DATA_DIR || "./data/local",
      "provider-config.json",
    );
    saved = stockSchema.parse(JSON.parse(await readFile(path, "utf8")));
  } catch {
    // Public image sources are always available without extra credentials.
  }
  return {
    pexelsKey:
      saved?.imageSearch?.pexelsKey || process.env.PEXELS_API_KEY?.trim(),
    pixabayKey:
      saved?.imageSearch?.pixabayKey || process.env.PIXABAY_API_KEY?.trim(),
  };
}
