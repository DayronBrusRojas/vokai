"use client";

import { useState } from "react";
import {
  readingMediaUrl,
  type ReadingNovel,
} from "../../../../src/domain/reading";

/**
 * Cover image of a novel with the Vokai placeholder as fallback.
 * The placeholder remains when there is no cover or the image fails to load.
 */
export function NovelCover({
  readingId,
  novel,
  title,
  palette = 0,
  className = "",
}: {
  readingId: string;
  novel?: ReadingNovel;
  title: string;
  palette?: number;
  className?: string;
}) {
  const cover = novel?.cover;
  const src = cover ? readingMediaUrl(readingId, cover.assetKey) : "";
  const [failed, setFailed] = useState("");
  const showImage = Boolean(cover) && failed !== src;
  return (
    <span
      className={`reading-book-cover ${className}`.trim()}
      data-palette={palette % 3}
      data-image={showImage ? "true" : undefined}
      {...(showImage ? {} : { "aria-hidden": true })}
    >
      {showImage && cover ? (
        // eslint-disable-next-line @next/next/no-img-element -- covers are served by a private route with its own caching
        <img
          src={src}
          alt={cover.alt}
          loading="lazy"
          decoding="async"
          width={cover.width}
          height={cover.height}
          onError={() => setFailed(src)}
        />
      ) : (
        title.trim().match(/\p{L}/u)?.[0]?.toUpperCase() || "V"
      )}
    </span>
  );
}
