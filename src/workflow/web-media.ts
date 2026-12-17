import type { ReadingIllustration, ReadingNovel } from "../domain/reading.ts";
import { fetchPublicHttps } from "../http/public-fetch.ts";
import {
  detectImageExtension,
  imageDimensions,
  saveUploadedImage,
} from "../storage/media.ts";
import {
  minIllustrationSide,
  type ImageCandidate,
  type RecoveredImage,
} from "./web-novel.ts";

type Download = typeof fetchPublicHttps;
const minCoverSide = 80;
/** Raw download limit: web novel covers are often 3–5 MB PNGs. */
const maxDownloadBytes = 8_000_000;
/** Stored images stay under the media store's 2 MB cap and a reading-friendly size. */
const maxStoredBytes = 1_500_000;
const maxStoredSide = 1600;

/**
 * Re-encodes large images as WebP so they fit the media store. Small images are kept
 * byte for byte. Returns undefined when the image cannot be decoded safely.
 */
export async function fitWebImage(
  bytes: Uint8Array,
): Promise<Uint8Array | undefined> {
  const size = imageDimensions(bytes);
  if (
    bytes.byteLength <= maxStoredBytes &&
    size &&
    Math.max(size.width, size.height) <= maxStoredSide
  )
    return bytes;
  try {
    const { default: sharp } = await import("sharp");
    const output = await sharp(bytes, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize({
        width: maxStoredSide,
        height: maxStoredSide,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 80 })
      .toBuffer();
    return output.byteLength <= 2_000_000 ? new Uint8Array(output) : undefined;
  } catch {
    return undefined;
  }
}
const imageTypes =
  /^(?:image\/(?:jpeg|jpg|png|webp)|(?:application|binary)\/octet-stream)$/;

export type StoredImage = {
  assetKey: string;
  sourceUrl: string;
  width?: number;
  height?: number;
};

/**
 * Downloads the first usable URL through the SSRF-safe fetcher and stores it in the
 * content-addressed media folder (magic bytes validated, large images re-encoded
 * as WebP to stay under the 2 MB cap). Never throws:
 * a remote image that cannot be fetched simply yields `undefined`.
 */
export async function downloadWebImage(
  urls: string[],
  referer: string | undefined,
  signal: AbortSignal,
  download: Download = fetchPublicHttps,
): Promise<StoredImage | undefined> {
  for (const url of urls) {
    if (signal.aborted) return;
    try {
      const response = await download(url, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]),
        maxBytes: maxDownloadBytes,
        maxRedirects: 2,
        headers: {
          Accept: "image/webp,image/png,image/jpeg;q=0.9,*/*;q=0.1",
          ...(referer?.startsWith("https://") ? { Referer: referer } : {}),
        },
        allowedContentTypes: imageTypes,
      });
      if (!detectImageExtension(response.bytes)) continue;
      const bytes = await fitWebImage(response.bytes);
      if (!bytes) continue;
      const assetKey = await saveUploadedImage(bytes);
      return {
        assetKey,
        sourceUrl: url,
        ...imageDimensions(bytes),
      };
    } catch {
      /* Try the next candidate. */
    }
  }
}

export async function downloadIllustrations(
  images: RecoveredImage[],
  referer: string | undefined,
  signal: AbortSignal,
  download?: Download,
): Promise<{ illustrations: ReadingIllustration[]; warnings: string[] }> {
  if (!images.length) return { illustrations: [], warnings: [] };
  const budget = AbortSignal.any([signal, AbortSignal.timeout(10_000)]);
  const stored: (StoredImage | undefined)[] = new Array(images.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(4, images.length) }, async () => {
      while (next < images.length) {
        const index = next++;
        stored[index] = await downloadWebImage(
          images[index].urls,
          referer,
          budget,
          download,
        );
      }
    }),
  );
  const keys = new Set<string>();
  const illustrations: ReadingIllustration[] = [];
  let failed = 0;
  images.forEach((image, index) => {
    const file = stored[index];
    if (!file) failed++;
    else if (
      (file.width && file.width < minIllustrationSide) ||
      (file.height && file.height < minIllustrationSide)
    )
      return; // Icons and tracking pixels are only recognisable by their real size.
    else if (!keys.has(file.assetKey)) {
      keys.add(file.assetKey);
      illustrations.push({
        paragraph: image.paragraph,
        assetKey: file.assetKey,
        alt: image.alt || image.caption || "Ilustración del capítulo",
        ...(image.caption ? { caption: image.caption } : {}),
        sourceUrl: file.sourceUrl,
        ...(file.width ? { width: file.width } : {}),
        ...(file.height ? { height: file.height } : {}),
      });
    }
  });
  const warnings = failed
    ? [
        `No se pudieron descargar ${failed} de ${images.length} ilustraciones del capítulo. El texto se importó completo.`,
      ]
    : [];
  return { illustrations, warnings };
}

export async function downloadNovelCover(
  candidates: ImageCandidate[],
  title: string,
  referer: string | undefined,
  signal: AbortSignal,
  download?: Download,
  reuse?: ReadingNovel["cover"],
): Promise<ReadingNovel["cover"] | undefined> {
  const budget = AbortSignal.any([signal, AbortSignal.timeout(12_000)]);
  for (const candidate of candidates) {
    if (reuse && reuse.sourceUrl === candidate.url) return reuse;
    const file = await downloadWebImage(
      [candidate.url],
      referer,
      budget,
      download,
    );
    if (
      !file ||
      (file.width && file.width < minCoverSide) ||
      (file.height && file.height < minCoverSide)
    )
      continue;
    return {
      assetKey: file.assetKey,
      alt: `Portada de ${title}`.slice(0, 300),
      sourceUrl: file.sourceUrl,
      ...(file.width ? { width: file.width } : {}),
      ...(file.height ? { height: file.height } : {}),
    };
  }
}
