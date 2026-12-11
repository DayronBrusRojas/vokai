import type { LookupAddress } from "node:dns";
import { lookup } from "node:dns/promises";
import type { IncomingMessage } from "node:http";
import { get } from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { pipeline } from "node:stream";
import { createBrotliDecompress, createGunzip, createInflate } from "node:zlib";

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (
    parts.length !== 4 ||
    parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)
  ) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 192 && b === 0) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true;
  return false;
}

export function isPrivateOrReservedIp(address: string): boolean {
  const normalized = address.toLowerCase().replace(/^\[|\]$/g, "");
  const kind = isIP(normalized);
  if (kind === 4) return isPrivateIpv4(normalized);
  if (kind !== 6) return true;

  if (normalized === "::" || normalized === "::1") return true;
  if (normalized.startsWith("::ffff:")) {
    const mapped = normalized.slice(7);
    if (isIP(mapped) === 4) return isPrivateIpv4(mapped);
    const hexParts = mapped.split(":");
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        const ipv4 = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
        return isPrivateIpv4(ipv4);
      }
    }
    return true;
  }
  const firstHex = parseInt(normalized.split(":")[0] || "0", 16);
  if (Number.isNaN(firstHex)) return true;
  // fc00::/7 (unique local), fe80::/10 (link-local), ff00::/8 (multicast)
  if ((firstHex & 0xfe00) === 0xfc00) return true;
  if ((firstHex & 0xffc0) === 0xfe80) return true;
  if ((firstHex & 0xff00) === 0xff00) return true;
  return false;
}

async function resolvePublicHttps(rawUrl: string | URL, signal?: AbortSignal) {
  signal?.throwIfAborted();
  const url = rawUrl instanceof URL ? rawUrl : new URL(rawUrl);
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    !url.hostname
  ) {
    throw new Error(
      "Solo se admiten direcciones HTTPS públicas sin credenciales ni puertos personalizados.",
    );
  }
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    throw new Error("Las direcciones locales o internas no están permitidas.");
  }
  if (isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error(
        "Las direcciones IP privadas o reservadas no están permitidas.",
      );
    }
    return { url, records: [] };
  }
  const records = await new Promise<LookupAddress[]>((resolve, reject) => {
    const abort = () => reject(signal?.reason);
    signal?.addEventListener("abort", abort, { once: true });
    void lookup(host, { all: true })
      .then(resolve, reject)
      .finally(() => signal?.removeEventListener("abort", abort));
  });
  if (
    !records.length ||
    records.some((entry) => isPrivateOrReservedIp(entry.address))
  ) {
    throw new Error(
      "No se pudo verificar un destino público seguro para esta URL.",
    );
  }
  return { url, records };
}

export async function assertPublicHttpsUrl(rawUrl: string | URL): Promise<URL> {
  return (await resolvePublicHttps(rawUrl)).url;
}

function requestPublic(
  { url, records }: Awaited<ReturnType<typeof resolvePublicHttps>>,
  signal: AbortSignal,
  headers?: Record<string, string>,
) {
  // Use the approved addresses for this hop while preserving TLS identity and Host.
  const pinnedLookup: LookupFunction = (_hostname, options, callback) => {
    const matching = options.family
      ? records.filter((entry) => entry.family === options.family)
      : records;
    if (!matching.length) {
      callback(
        new Error(
          "No se pudo verificar un destino público seguro para esta URL.",
        ),
        "",
      );
    } else if (options.all) {
      callback(null, matching);
    } else {
      callback(null, matching[0].address, matching[0].family);
    }
  };
  return new Promise<IncomingMessage>((resolve, reject) => {
    get(
      url,
      {
        agent: false,
        signal,
        ...(records.length ? { lookup: pinnedLookup } : {}),
        headers: {
          "User-Agent": "Vokai/0.3 (https://github.com/DayronBrusRojas/vokai)",
          "Accept-Encoding": "identity",
          ...headers,
        },
      },
      resolve,
    ).once("error", reject);
  });
}

export async function fetchPublicHttps(
  rawUrl: string,
  options: {
    signal: AbortSignal;
    maxBytes: number;
    maxRedirects?: number;
    headers?: Record<string, string>;
    allowedContentTypes?: RegExp;
    allowedHosts?: string[];
    onDownload?: () => Promise<void>;
  },
): Promise<{ url: string; contentType: string; bytes: Uint8Array }> {
  const maxRedirects = options.maxRedirects ?? 3;
  let destination = await resolvePublicHttps(rawUrl, options.signal);

  for (let hop = 0; hop <= maxRedirects; hop++) {
    options.signal.throwIfAborted();
    const currentUrl = destination.url;
    if (
      options.allowedHosts &&
      !options.allowedHosts.includes(currentUrl.hostname.toLowerCase())
    ) {
      throw new Error("Ese sitio no está habilitado.");
    }
    const response = await requestPublic(
      destination,
      options.signal,
      options.headers,
    );
    const status = response.statusCode ?? 0;

    if (status >= 300 && status < 400) {
      response.destroy();
      const location = response.headers.location;
      if (!location || hop === maxRedirects) {
        throw new Error("La dirección realizó demasiadas redirecciones.");
      }
      destination = await resolvePublicHttps(
        new URL(location, currentUrl),
        options.signal,
      );
      continue;
    }

    if (status < 200 || status >= 300) {
      response.destroy();
      throw new Error(`El servidor respondió con estado HTTP ${status}.`);
    }

    const contentType =
      response.headers["content-type"]?.split(";")[0]?.trim().toLowerCase() ??
      "";
    if (
      options.allowedContentTypes &&
      !options.allowedContentTypes.test(contentType)
    ) {
      response.destroy();
      throw new Error(
        `Tipo de contenido no compatible (${contentType || "desconocido"}).`,
      );
    }

    const declaredLength = Number(response.headers["content-length"] ?? 0);
    if (declaredLength > options.maxBytes) {
      response.destroy();
      throw new Error("El recurso supera el tamaño máximo permitido.");
    }

    const encoding = response.headers["content-encoding"]?.toLowerCase();
    const codec =
      encoding === "br"
        ? createBrotliDecompress()
        : encoding === "gzip"
          ? createGunzip()
          : encoding === "deflate"
            ? createInflate()
            : undefined;
    if (encoding && encoding !== "identity" && !codec) {
      response.destroy();
      throw new Error("Codificación de contenido no compatible.");
    }
    const stream = codec ? pipeline(response, codec, () => {}) : response;
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      await options.onDownload?.();
      for await (const value of stream as AsyncIterable<Buffer>) {
        total += value.byteLength;
        if (total > options.maxBytes) {
          throw new Error("El recurso supera el tamaño máximo permitido.");
        }
        chunks.push(value);
      }
    } finally {
      stream.destroy();
    }

    return {
      url: currentUrl.href,
      contentType,
      bytes: new Uint8Array(Buffer.concat(chunks)),
    };
  }
  throw new Error("No se pudo completar la descarga pública.");
}
