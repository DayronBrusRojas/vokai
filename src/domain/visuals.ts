import type { ImageAsset, VisualDirection } from "./contracts.ts";
import type {
  ImageGenerationProvider,
  ImageSearchProvider,
} from "./providers.ts";

export function sharesVisualSubject(lemma: string, text: string) {
  const subject = lemma.toLowerCase().match(/[a-z]{3,}/g) ?? [];
  const words = new Set(text.toLowerCase().match(/[a-z]+/g) ?? []);
  return (
    subject.length > 0 &&
    subject.every(
      (word) =>
        words.has(word) || words.has(word + "s") || words.has(word + "es"),
    )
  );
}

export async function resolveVisual(
  direction: VisualDirection,
  options: {
    approvedForSense?: ImageAsset;
    manual?: ImageAsset;
    search?: ImageSearchProvider;
    generator?: ImageGenerationProvider;
    approve: (
      asset: ImageAsset,
      direction: VisualDirection,
    ) => Promise<boolean>;
    signal: AbortSignal;
  },
): Promise<
  | { status: "attached"; asset: ImageAsset }
  | { status: "no-image"; incomplete: boolean }
> {
  if (options.manual) return { status: "attached", asset: options.manual };
  if (direction.suitability === "omit")
    return { status: "no-image", incomplete: false };
  if (options.approvedForSense)
    return { status: "attached", asset: options.approvedForSense };

  let incomplete = false;
  if (options.search) {
    for (const query of [direction.searchQuery, ...direction.alternatives]) {
      options.signal.throwIfAborted();
      try {
        for (const asset of await options.search.search(
          query,
          options.signal,
        )) {
          options.signal.throwIfAborted();
          if (await options.approve(asset, direction))
            return { status: "attached", asset };
        }
      } catch {
        options.signal.throwIfAborted();
        incomplete = true;
      }
    }
  }

  const generator = options.generator;
  if (
    generator?.billingMode === "local" ||
    generator?.billingMode === "free-tier"
  ) {
    options.signal.throwIfAborted();
    try {
      const asset = await generator.generate(direction, options.signal);
      if (await options.approve(asset, direction))
        return { status: "attached", asset };
    } catch {
      options.signal.throwIfAborted();
      incomplete = true;
    }
  }
  return { status: "no-image", incomplete };
}
