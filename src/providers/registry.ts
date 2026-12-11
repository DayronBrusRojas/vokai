import type { ImageSearchProvider } from "../domain/providers.ts";
import { commonsSearch } from "./commons.ts";
import { openverseSearch } from "./openverse.ts";
import { pexelsSearch } from "./pexels.ts";
import { pixabaySearch } from "./pixabay.ts";
import { wikipediaImageSearch } from "./wikipedia.ts";

export function getImageSearchProviders(): ImageSearchProvider[] {
  return [
    wikipediaImageSearch,
    commonsSearch,
    openverseSearch,
    pexelsSearch,
    pixabaySearch,
  ];
}
