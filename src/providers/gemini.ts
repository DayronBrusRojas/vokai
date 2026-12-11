import { z } from "zod";
import type { ImageAsset, VisualDirection } from "../domain/contracts.ts";
import type {
  LanguageModelProvider,
  VisionProvider,
} from "../domain/providers.ts";
import { fetchPublicHttps } from "../http/public-fetch.ts";
import { readMedia } from "../storage/media.ts";

export const GEMINI_FREE_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
] as const;

export function stripSchemaMeta(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(stripSchemaMeta);
  if (schema && typeof schema === "object") {
    const copy: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(schema)) {
      if (key === "$schema") continue;
      copy[key] = stripSchemaMeta(value);
    }
    return copy;
  }
  return schema;
}

const geminiResponseSchema = z.object({
  candidates: z
    .array(
      z.object({
        finishReason: z.string().optional(),
        content: z
          .object({
            parts: z.array(z.object({ text: z.string().optional() })),
          })
          .optional(),
      }),
    )
    .optional(),
  promptFeedback: z.object({ blockReason: z.string().optional() }).optional(),
  error: z
    .object({
      code: z.number().optional(),
      message: z.string().optional(),
      status: z.string().optional(),
    })
    .optional(),
});

function formatGeminiFailure(status: number, bodyText: string): Error {
  if (status === 429 || bodyText.includes("RESOURCE_EXHAUSTED")) {
    return new Error(
      "Se alcanzó el límite temporal de la cuota gratuita de Gemini. Espera un minuto o cambia de proveedor.",
    );
  }
  if (
    status === 401 ||
    status === 403 ||
    bodyText.includes("API_KEY_INVALID")
  ) {
    return new Error(
      "La clave de Gemini Developer API no es válida o no tiene permiso para este modelo.",
    );
  }
  if (status === 404) {
    return new Error("El modelo seleccionado en Gemini no está disponible.");
  }
  return new Error(`Gemini respondió con error HTTP ${status}.`);
}

export async function checkGeminiConnection(apiKey: string, model: string) {
  const started = performance.now();
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    return {
      connected: false,
      latencyMs: 0,
      message: "Falta configurar la clave de Gemini Developer API.",
    };
  }
  const targetModel = model.trim() || "gemini-2.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}`;
  try {
    const response = await fetch(url, {
      headers: { "x-goog-api-key": cleanKey },
      signal: AbortSignal.timeout(8000),
      redirect: "error",
      cache: "no-store",
    });
    const latencyMs = Math.round(performance.now() - started);
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      return {
        connected: false,
        latencyMs,
        message: formatGeminiFailure(response.status, text).message,
      };
    }
    return {
      connected: true,
      latencyMs,
      message: `Conectado a ${targetModel} (nivel gratuito sin facturación).`,
    };
  } catch (error) {
    return {
      connected: false,
      latencyMs: Math.round(performance.now() - started),
      message:
        error instanceof Error
          ? error.message
          : "No se pudo contactar a Gemini Developer API.",
    };
  }
}

export function createGeminiProvider(
  apiKey: string,
  model = "gemini-2.5-flash",
): LanguageModelProvider & VisionProvider {
  const targetModel = model.trim() || "gemini-2.5-flash";

  return {
    id: "gemini",
    capabilities: ["structuredOutput", "textGeneration", "vision"],
    requiresApiKey: true,
    billingMode: "free-tier",

    async generate({ instructions, data, outputSchema }, signal) {
      if (!apiKey.trim()) {
        throw new Error(
          "Falta la clave de Gemini Developer API. Configúrala en Ajustes o GEMINI_API_KEY.",
        );
      }
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent`;
      const response = await fetch(url, {
        method: "POST",
        signal,
        redirect: "error",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey.trim(),
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: instructions }] },
          contents: [{ role: "user", parts: [{ text: JSON.stringify(data) }] }],
          generationConfig: {
            temperature: 0.15,
            maxOutputTokens: 4096,
            responseMimeType: "application/json",
            responseJsonSchema: stripSchemaMeta(outputSchema),
          },
        }),
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => "");
        throw formatGeminiFailure(response.status, errorText);
      }

      const payload = geminiResponseSchema.parse(await response.json());
      if (payload.promptFeedback?.blockReason) {
        throw new Error(
          "Gemini no pudo procesar el contenido por reglas de seguridad.",
        );
      }
      const candidate = payload.candidates?.[0];
      if (candidate?.finishReason === "MAX_TOKENS") {
        throw new Error("El modelo agotó el límite de salida.");
      }
      const text = candidate?.content?.parts
        ?.map((p) => p.text ?? "")
        .join("")
        .trim();
      if (!text) {
        throw new Error("Gemini devolvió una respuesta vacía.");
      }
      return JSON.parse(text);
    },

    async assess(asset: ImageAsset, direction: VisualDirection, signal) {
      if (!apiKey.trim()) {
        throw new Error("Falta la clave de Gemini para evaluación visual.");
      }
      let bytes: Uint8Array;
      let mimeType: string;
      if (asset.assetKey) {
        const local = await readMedia(asset.assetKey);
        if (!local) throw new Error("Imagen local no encontrada.");
        bytes = local.data;
        mimeType = local.type;
      } else if (asset.imageUrl) {
        const downloaded = await fetchPublicHttps(asset.imageUrl, {
          signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
          maxBytes: 1_500_000,
          maxRedirects: 2,
          allowedContentTypes: /^image\/(jpeg|jpg|png|webp)$/,
        });
        bytes = downloaded.bytes;
        mimeType =
          downloaded.contentType === "image/jpg"
            ? "image/jpeg"
            : downloaded.contentType;
      } else {
        return { relevant: false, reason: "Sin imagen para evaluar." };
      }

      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent`;
      const response = await fetch(url, {
        method: "POST",
        signal,
        redirect: "error",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey.trim(),
        },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                {
                  inlineData: {
                    mimeType,
                    data: Buffer.from(bytes).toString("base64"),
                  },
                },
                {
                  text: `Decide whether this image clearly illustrates the vocabulary concept "${direction.concept}". Criteria: ${direction.relevanceCriteria.join("; ")}. Avoid unrelated senses (${(direction.avoidTerms ?? []).join(", ") || "none"}). Return JSON {relevant, reason}.`,
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            maxOutputTokens: 200,
            responseMimeType: "application/json",
            responseJsonSchema: {
              type: "object",
              properties: {
                relevant: { type: "boolean" },
                reason: { type: "string" },
              },
              required: ["relevant", "reason"],
              additionalProperties: false,
            },
          },
        }),
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => "");
        throw formatGeminiFailure(response.status, errorText);
      }
      const payload = geminiResponseSchema.parse(await response.json());
      const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) return { relevant: false, reason: "Sin respuesta visual." };
      return z
        .object({ relevant: z.boolean(), reason: z.string() })
        .parse(JSON.parse(text));
    },
  };
}
