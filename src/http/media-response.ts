/**
 * Serves a stored media file with byte-range support. WebKit (Safari and
 * every iPad browser) only plays audio whose response declares its length
 * and answers `Range` requests with `206 Partial Content`.
 */
export function mediaResponse(
  request: Request,
  media: { data: Uint8Array; type: string },
  headers: Record<string, string> = {},
): Response {
  const size = media.data.byteLength;
  const base = {
    ...headers,
    "Content-Type": media.type,
    "Accept-Ranges": "bytes",
    "Cache-Control": headers["Cache-Control"] ?? "private, no-store",
  };
  const range = parseRange(request.headers.get("range"), size);
  if (range === "invalid") {
    return new Response(null, {
      status: 416,
      headers: { ...base, "Content-Range": `bytes */${size}` },
    });
  }
  if (!range) {
    return new Response(new Uint8Array(media.data), {
      headers: { ...base, "Content-Length": String(size) },
    });
  }
  const [start, end] = range;
  return new Response(new Uint8Array(media.data.subarray(start, end + 1)), {
    status: 206,
    headers: {
      ...base,
      "Content-Length": String(end - start + 1),
      "Content-Range": `bytes ${start}-${end}/${size}`,
    },
  });
}

/** Parses a single `bytes=` range; multi-range requests get the full body. */
export function parseRange(
  header: string | null,
  size: number,
): [number, number] | "invalid" | undefined {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? "");
  if (!match || (!match[1] && !match[2])) return undefined;
  if (!match[1]) {
    const suffix = Number(match[2]);
    if (!suffix || !size) return "invalid";
    return [Math.max(0, size - suffix), size - 1];
  }
  const start = Number(match[1]);
  const end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (start >= size || end < start) return "invalid";
  return [start, end];
}
