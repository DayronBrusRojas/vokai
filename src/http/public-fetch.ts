import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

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

export async function assertPublicHttpsUrl(rawUrl: string | URL): Promise<URL> {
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
  const host = url.hostname.toLowerCase();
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
    return url;
  }
  const records = await lookup(host, { all: true });
  if (
    !records.length ||
    records.some((entry) => isPrivateOrReservedIp(entry.address))
  ) {
    throw new Error(
      "No se pudo verificar un destino público seguro para esta URL.",
    );
  }
  return url;
}

export async function fetchPublicHttps(
  rawUrl: string,
  options: {
    signal: AbortSignal;
    maxBytes: number;
    maxRedirects?: number;
    headers?: Record<string, string>;
    allowedContentTypes?: RegExp;
  },
): Promise<{ url: string; contentType: string; bytes: Uint8Array }> {
  const maxRedirects = options.maxRedirects ?? 3;
  let currentUrl = await assertPublicHttpsUrl(rawUrl);

  for (let hop = 0; hop <= maxRedirects; hop++) {
    options.signal.throwIfAborted();
    const response = await fetch(currentUrl, {
      signal: options.signal,
      redirect: "manual",
      headers: {
        "User-Agent": "Vokai/0.3 (https://github.com/DayronBrusRojas/vokai)",
        ...options.headers,
      },
    });

    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel();
      const location = response.headers.get("location");
      if (!location || hop === maxRedirects) {
        throw new Error("La dirección realizó demasiadas redirecciones.");
      }
      currentUrl = await assertPublicHttpsUrl(new URL(location, currentUrl));
      continue;
    }

    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw new Error(
        `El servidor respondió con estado HTTP ${response.status}.`,
      );
    }

    const contentType =
      response.headers
        .get("content-type")
        ?.split(";")[0]
        ?.trim()
        .toLowerCase() ?? "";
    if (
      options.allowedContentTypes &&
      !options.allowedContentTypes.test(contentType)
    ) {
      await response.body.cancel();
      throw new Error(
        `Tipo de contenido no compatible (${contentType || "desconocido"}).`,
      );
    }

    const declaredLength = Number(response.headers.get("content-length") ?? 0);
    if (declaredLength > options.maxBytes) {
      await response.body.cancel();
      throw new Error("El recurso supera el tamaño máximo permitido.");
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > options.maxBytes) {
          throw new Error("El recurso supera el tamaño máximo permitido.");
        }
        chunks.push(value);
      }
    } finally {
      await reader.cancel().catch(() => {});
    }

    return {
      url: currentUrl.href,
      contentType,
      bytes: new Uint8Array(Buffer.concat(chunks)),
    };
  }
  throw new Error("No se pudo completar la descarga pública.");
}
