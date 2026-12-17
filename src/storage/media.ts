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

/** Reads pixel dimensions from the image header without decoding it. */
export function imageDimensions(
  bytes: Uint8Array,
): { width: number; height: number } | undefined {
  const kind = detectImageExtension(bytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const valid = (width: number, height: number) =>
    width > 0 && height > 0 ? { width, height } : undefined;
  if (kind === "png" && bytes.byteLength >= 24)
    return valid(view.getUint32(16), view.getUint32(20));
  if (kind === "webp" && bytes.byteLength >= 30) {
    const chunk = String.fromCharCode(...bytes.subarray(12, 16));
    if (chunk === "VP8X")
      return valid(
        1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)),
        1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)),
      );
    if (chunk === "VP8L")
      return valid(
        1 + (bytes[21] | ((bytes[22] & 0x3f) << 8)),
        1 + ((bytes[22] >> 6) | (bytes[23] << 2) | ((bytes[24] & 0x0f) << 10)),
      );
    if (chunk === "VP8 ")
      return valid(
        view.getUint16(26, true) & 0x3fff,
        view.getUint16(28, true) & 0x3fff,
      );
  }
  if (kind === "jpeg") {
    let offset = 2;
    while (offset + 9 < bytes.byteLength) {
      if (bytes[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = bytes[offset + 1];
      if (marker === 0xff) {
        offset++;
        continue;
      }
      if (
        marker === 0xd8 ||
        marker === 0x01 ||
        (marker >= 0xd0 && marker <= 0xd7)
      ) {
        offset += 2;
        continue;
      }
      const length = view.getUint16(offset + 2);
      if (
        marker >= 0xc0 &&
        marker <= 0xcf &&
        marker !== 0xc4 &&
        marker !== 0xc8 &&
        marker !== 0xcc
      )
        return valid(view.getUint16(offset + 7), view.getUint16(offset + 5));
      if (length < 2) return undefined;
      offset += 2 + length;
    }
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
