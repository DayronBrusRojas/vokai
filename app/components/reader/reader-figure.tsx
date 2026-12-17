"use client";

import { useEffect, useRef, useState } from "react";
import {
  readingMediaUrl,
  type ReadingIllustration,
} from "../../../src/domain/reading";

/** Only http(s) links from imported pages are rendered as clickable sources. */
function safeSource(url: string) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:"
      ? parsed.href
      : undefined;
  } catch {
    return undefined;
  }
}

function SourceLink({ url }: { url: string }) {
  const href = safeSource(url);
  return href ? (
    <a href={href} target="_blank" rel="noreferrer noopener">
      Fuente
    </a>
  ) : null;
}

/**
 * Inline illustration between paragraphs. It carries no `data-paragraph`
 * attribute so word lookup, audio highlight and position restore keep
 * addressing only the text paragraphs.
 */
export function ReadingFigure({
  readingId,
  illustration,
}: {
  readingId: string;
  illustration: ReadingIllustration;
}) {
  const src = readingMediaUrl(readingId, illustration.assetKey);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const { width, height } = illustration;
  return (
    <figure className="reader-figure" data-reader-figure>
      {failed ? (
        <p
          className="reader-figure-missing"
          role="img"
          aria-label={illustration.alt}
        >
          Ilustración no disponible
        </p>
      ) : (
        <button
          type="button"
          className="reader-figure-zoom"
          aria-label={`Ampliar ilustración: ${illustration.alt}`}
          onClick={() => setOpen(true)}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- imported media come from a private route */}
          <img
            src={src}
            alt={illustration.alt}
            loading="lazy"
            decoding="async"
            width={width}
            height={height}
            style={
              width && height
                ? { aspectRatio: `${width} / ${height}` }
                : undefined
            }
            onError={() => setFailed(true)}
          />
        </button>
      )}
      <figcaption>
        {illustration.caption && <span>{illustration.caption} </span>}
        <SourceLink url={illustration.sourceUrl} />
      </figcaption>
      {open && (
        <ReaderLightbox
          src={src}
          illustration={illustration}
          onClose={() => setOpen(false)}
        />
      )}
    </figure>
  );
}

function ReaderLightbox({
  src,
  illustration,
  onClose,
}: {
  src: string;
  illustration: ReadingIllustration;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
    return () => node?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="reader-lightbox"
      aria-label={illustration.alt}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form method="dialog" className="reader-lightbox-body">
        <button
          type="submit"
          className="reader-lightbox-close"
          aria-label="Cerrar imagen"
        >
          ×
        </button>
        {/* eslint-disable-next-line @next/next/no-img-element -- imported media come from a private route */}
        <img src={src} alt={illustration.alt} decoding="async" />
        <p>
          {illustration.caption && <span>{illustration.caption} </span>}
          <SourceLink url={illustration.sourceUrl} />
        </p>
      </form>
    </dialog>
  );
}
