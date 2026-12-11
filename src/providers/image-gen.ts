import { imageSchema, type VisualDirection } from "../domain/contracts.ts";
import type { ImageGenerationProvider } from "../domain/providers.ts";
import { saveUploadedImage } from "../storage/media.ts";
import {
  type ImageGeneratorMode,
  type StoredProviderConfig,
} from "../storage/settings.ts";

export function buildEducationalIllustrationPrompt(
  direction: VisualDirection,
): string {
  const coreScene =
    direction.generationPrompt?.trim() ||
    direction.visualDescription?.trim() ||
    direction.concept;
  const required = direction.requiredVisualElements?.length
    ? `Key visual elements: ${direction.requiredVisualElements.slice(0, 5).join(", ")}.`
    : "";
  const forbidden =
    direction.forbiddenAssociations?.length || direction.avoidTerms?.length
      ? `Avoid unrelated objects or senses: ${[
          ...(direction.forbiddenAssociations ?? []),
          ...(direction.avoidTerms ?? []),
        ]
          .slice(0, 6)
          .join(", ")}.`
      : "";

  return [
    "Clear minimalist editorial educational illustration for a vocabulary flashcard.",
    `Single clear central scene depicting the meaning: ${coreScene}.`,
    required,
    "Simple warm off-white background, clean composition, minimal distractions, high readability at small card size.",
    "Strictly NO text, NO words, NO letters, NO captions, NO watermarks.",
    forbidden,
  ]
    .filter(Boolean)
    .join(" ");
}

async function generateViaLocalHttp(
  endpoint: string,
  model: string,
  prompt: string,
  negativePrompt: string,
  signal: AbortSignal,
): Promise<Uint8Array> {
  const cleanBase = endpoint.replace(/\/+$/, "");
  const isSdWebUi =
    cleanBase.includes(":7860") || cleanBase.endsWith("/sdapi/v1/txt2img");

  if (isSdWebUi) {
    const url = cleanBase.endsWith("/sdapi/v1/txt2img")
      ? cleanBase
      : `${cleanBase}/sdapi/v1/txt2img`;
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        prompt,
        negative_prompt: negativePrompt,
        width: 512,
        height: 512,
        steps: 20,
      }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(45_000)]),
    });
    if (!response.ok) {
      throw new Error(`Generador local HTTP ${response.status}.`);
    }
    const payload = (await response.json()) as { images?: string[] };
    const first = payload.images?.[0];
    if (!first) throw new Error("El generador local no devolvió imagen.");
    return Uint8Array.from(Buffer.from(first, "base64"));
  }

  const openAiUrl = cleanBase.endsWith("/v1/images/generations")
    ? cleanBase
    : `${cleanBase}/v1/images/generations`;
  const response = await fetch(openAiUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: model || "sdxl-turbo",
      prompt,
      size: "512x512",
      response_format: "b64_json",
    }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(45_000)]),
  });
  if (!response.ok) {
    throw new Error(`Generador local HTTP ${response.status}.`);
  }
  const payload = (await response.json()) as {
    data?: Array<{ b64_json?: string }>;
  };
  const b64 = payload.data?.[0]?.b64_json;
  if (!b64) throw new Error("El endpoint local no devolvió b64_json.");
  return Uint8Array.from(Buffer.from(b64, "base64"));
}

async function generateViaCloudflareWorkersAi(
  accountId: string,
  apiToken: string,
  model: string,
  prompt: string,
  signal: AbortSignal,
): Promise<Uint8Array> {
  const safeModel = model.startsWith("@cf/")
    ? model
    : "@cf/black-forest-labs/flux-1-schnell";
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(
    accountId,
  )}/ai/run/${safeModel}`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ prompt, num_steps: 4 }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(35_000)]),
  });
  if (!response.ok) {
    if (response.status === 402 || response.status === 429) {
      throw new Error(
        "Cuota gratuita diaria de Cloudflare Workers AI agotada (sin cobro automático).",
      );
    }
    throw new Error(`Cloudflare Workers AI HTTP ${response.status}.`);
  }
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const json = (await response.json()) as {
      result?: { image?: string };
    };
    const b64 = json.result?.image;
    if (!b64) throw new Error("Cloudflare Workers AI no devolvió imagen.");
    return Uint8Array.from(Buffer.from(b64, "base64"));
  }
  return new Uint8Array(await response.arrayBuffer());
}

async function generateViaHuggingFaceFree(
  apiKey: string,
  model: string,
  prompt: string,
  signal: AbortSignal,
): Promise<Uint8Array> {
  const safeModel = model.trim() || "black-forest-labs/FLUX.1-schnell";
  const url = `https://router.huggingface.co/hf-inference/models/${safeModel}`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      Accept: "image/png,image/jpeg,image/webp",
    },
    body: JSON.stringify({ inputs: prompt }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(35_000)]),
  });
  if (!response.ok) {
    if (response.status === 402 || response.status === 429) {
      throw new Error(
        "Créditos gratuitos de Hugging Face agotados (Vokai no activa facturación).",
      );
    }
    throw new Error(`Hugging Face Inference HTTP ${response.status}.`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

export function createImageGenerationProvider(
  config: StoredProviderConfig["imageGenerator"],
): ImageGenerationProvider | undefined {
  if (!config || config.mode === "none") return undefined;

  if (config.mode === "local-http") {
    const endpoint = config.endpoint?.trim();
    if (!endpoint) return undefined;
    const modelId = config.model?.trim() || "local-illustration";
    return {
      id: "local-image-http",
      capabilities: ["imageGeneration", "localExecution"],
      requiresApiKey: false,
      billingMode: "local",
      async generate(direction, signal) {
        const prompt = buildEducationalIllustrationPrompt(direction);
        const negative =
          "text, words, letters, watermark, signature, blurry, crowded";
        const bytes = await generateViaLocalHttp(
          endpoint,
          modelId,
          prompt,
          negative,
          signal,
        );
        const assetKey = await saveUploadedImage(bytes);
        return imageSchema.parse({
          source: "generated",
          originKind: "generated",
          generatorModel: modelId,
          assetKey,
          creator: `IA local (${modelId})`,
          title: direction.targetConcept || direction.concept,
          license: "Generación local sin costo",
          description: direction.visualDescription || direction.concept,
          retrievedAt: new Date().toISOString(),
        });
      },
    };
  }

  if (config.mode === "cloudflare-workers-ai") {
    const accountId = config.accountId?.trim();
    const apiKey = config.apiKey?.trim();
    if (!accountId || !apiKey) return undefined;
    const modelId =
      config.model?.trim() || "@cf/black-forest-labs/flux-1-schnell";
    return {
      id: "cloudflare-workers-ai",
      capabilities: ["imageGeneration"],
      requiresApiKey: true,
      billingMode: "free-tier",
      async generate(direction, signal) {
        const prompt = buildEducationalIllustrationPrompt(direction);
        const bytes = await generateViaCloudflareWorkersAi(
          accountId,
          apiKey,
          modelId,
          prompt,
          signal,
        );
        const assetKey = await saveUploadedImage(bytes);
        return imageSchema.parse({
          source: "generated",
          originKind: "generated",
          generatorModel: modelId,
          assetKey,
          creator: `Cloudflare Workers AI (${modelId})`,
          title: direction.targetConcept || direction.concept,
          license: "Generación IA gratuita autorizada",
          description: direction.visualDescription || direction.concept,
          retrievedAt: new Date().toISOString(),
        });
      },
    };
  }

  if (config.mode === "huggingface-free") {
    const apiKey = config.apiKey?.trim();
    if (!apiKey) return undefined;
    const modelId = config.model?.trim() || "black-forest-labs/FLUX.1-schnell";
    return {
      id: "huggingface-free",
      capabilities: ["imageGeneration"],
      requiresApiKey: true,
      billingMode: "free-tier",
      async generate(direction, signal) {
        const prompt = buildEducationalIllustrationPrompt(direction);
        const bytes = await generateViaHuggingFaceFree(
          apiKey,
          modelId,
          prompt,
          signal,
        );
        const assetKey = await saveUploadedImage(bytes);
        return imageSchema.parse({
          source: "generated",
          originKind: "generated",
          generatorModel: modelId,
          assetKey,
          creator: `Hugging Face (${modelId})`,
          title: direction.targetConcept || direction.concept,
          license: "Generación IA gratuita autorizada",
          description: direction.visualDescription || direction.concept,
          retrievedAt: new Date().toISOString(),
        });
      },
    };
  }

  return undefined;
}

export async function checkImageGeneratorConnection(config: {
  mode: ImageGeneratorMode;
  endpoint?: string;
  model?: string;
  accountId?: string;
  apiKey?: string;
}): Promise<{
  mode: ImageGeneratorMode;
  configured: boolean;
  connected: boolean;
  message: string;
}> {
  if (config.mode === "none") {
    return {
      mode: "none",
      configured: false,
      connected: false,
      message:
        "Sin generador visual activo: se usa búsqueda semántica segura y las abstracciones sin coincidencia fiel quedan en estado pendiente.",
    };
  }
  if (config.mode === "local-http") {
    const endpoint = config.endpoint?.trim();
    if (!endpoint) {
      return {
        mode: "local-http",
        configured: false,
        connected: false,
        message:
          "Indica la URL de tu servidor local de imágenes (ej. http://127.0.0.1:7860).",
      };
    }
    try {
      const url = new URL(endpoint);
      const ping = await fetch(url.origin, {
        signal: AbortSignal.timeout(2500),
      }).catch(() => undefined);
      return {
        mode: "local-http",
        configured: true,
        connected: Boolean(ping),
        message: ping
          ? `Endpoint local accesible en ${url.origin}.`
          : `No se pudo contactar con ${url.origin}. Comprueba que el generador local esté encendido.`,
      };
    } catch {
      return {
        mode: "local-http",
        configured: false,
        connected: false,
        message: "La URL del generador local no es válida.",
      };
    }
  }
  if (config.mode === "cloudflare-workers-ai") {
    const ok = Boolean(config.accountId?.trim() && config.apiKey?.trim());
    return {
      mode: "cloudflare-workers-ai",
      configured: ok,
      connected: ok,
      message: ok
        ? "Credenciales de Cloudflare Workers AI guardadas (cuota gratuita diaria)."
        : "Falta Account ID o API Token de Cloudflare Workers AI.",
    };
  }
  const ok = Boolean(config.apiKey?.trim());
  return {
    mode: "huggingface-free",
    configured: ok,
    connected: ok,
    message: ok
      ? "Token de Hugging Face guardado (se detendrá si se agota la cuota gratuita)."
      : "Falta el token de Hugging Face Inference.",
  };
}
