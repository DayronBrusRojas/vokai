import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { ImageAsset } from "../domain/contracts.ts";
import { fetchPublicHttps } from "../http/public-fetch.ts";

export const mediaFolder = () =>
  resolve(process.env.APP_DATA_DIR || "./data/local", "media");

const contentTypes: Record<string, string> = {
  wav: "audio/wav",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export function detectImageExtension(
  bytes: Uint8Array,
): "jpeg" | "png" | "webp" | undefined {
  if (bytes.byteLength < 12) return undefined;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpeg";
  }
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return "png";
  }
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "webp";
  }
  return undefined;
}

export async function readMedia(assetKey: string) {
  const match = /^[a-f0-9]{64}\.(wav|jpeg|png|webp)$/.exec(assetKey);
  if (!match) return;
  try {
    return {
      data: await readFile(join(mediaFolder(), assetKey)),
      type: contentTypes[match[1]],
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

export async function writeMedia(path: string, bytes: Uint8Array) {
  await mkdir(mediaFolder(), { recursive: true });
  const temporary = path + "." + randomUUID() + ".tmp";
  try {
    await writeFile(temporary, bytes);
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}

export async function saveUploadedImage(bytes: Uint8Array): Promise<string> {
  if (bytes.byteLength > 2_000_000) {
    throw new Error("La imagen no puede superar los 2 MB.");
  }
  const extension = detectImageExtension(bytes);
  if (!extension) {
    throw new Error("Solo se admiten imágenes JPEG, PNG o WebP válidas.");
  }
  const hash = createHash("sha256").update(bytes).digest("hex");
  const key = `${hash}.${extension}`;
  const path = join(mediaFolder(), key);
  try {
    await stat(path);
    return key;
  } catch {
    await writeMedia(path, bytes);
    return key;
  }
}

export async function cacheImage(asset: ImageAsset, signal: AbortSignal) {
  if (!asset.imageUrl) return asset.assetKey;
  const hash = createHash("sha256").update(asset.imageUrl).digest("hex");
  for (const extension of ["jpeg", "png", "webp"]) {
    const file = `${hash}.${extension}`;
    try {
      await stat(join(mediaFolder(), file));
      return file;
    } catch {
      /* Cache miss. */
    }
  }
  const downloaded = await fetchPublicHttps(asset.imageUrl, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
    maxBytes: 2_000_000,
    maxRedirects: 2,
    allowedContentTypes: /^image\/(jpeg|jpg|png|webp)$/,
  });
  const extension = detectImageExtension(downloaded.bytes);
  if (!extension) return undefined;
  const key = `${hash}.${extension}`;
  await writeMedia(join(mediaFolder(), key), downloaded.bytes);
  return key;
}

export async function persistRetrievedImage(
  asset: ImageAsset,
  signal: AbortSignal,
) {
  const assetKey = asset.assetKey || (await cacheImage(asset, signal));
  return assetKey ? { ...asset, assetKey } : undefined;
}
