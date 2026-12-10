import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { ImageAsset } from "../domain/contracts.ts";

export const mediaFolder = () =>
  resolve(process.env.APP_DATA_DIR || "./data/local", "media");
const contentTypes: Record<string, string> = {
  wav: "audio/wav",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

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

export async function cacheImage(asset: ImageAsset, signal: AbortSignal) {
  const url = new URL(asset.imageUrl);
  if (
    url.protocol !== "https:" ||
    !["thumb.wikimedia.org", "upload.wikimedia.org"].includes(url.hostname) ||
    url.port
  )
    return;
  const hash = createHash("sha256").update(url.href).digest("hex");
  for (const extension of ["jpeg", "png", "webp"]) {
    const file = hash + "." + extension;
    try {
      await stat(join(mediaFolder(), file));
      return file;
    } catch {
      /* Cache miss. */
    }
  }
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(9000)]),
    redirect: "error",
  });
  const type = response.headers.get("content-type")?.split(";")[0];
  const extension = Object.entries(contentTypes).find(
    ([ext, mime]) => ext !== "wav" && mime === type,
  )?.[0];
  if (!response.ok || !extension || !response.body) return;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 1_000_000) return;
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  const key = hash + "." + extension;
  await writeMedia(join(mediaFolder(), key), Buffer.concat(chunks));
  return key;
}
