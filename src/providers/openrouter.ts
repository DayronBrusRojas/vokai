import { z } from "zod";
import type { LanguageModelProvider } from "../domain/providers.ts";

export const OPENROUTER_FREE_MODELS = [
  "openrouter/free",
  "nvidia/nemotron-3.5-super-vl:free",
  "meta/muse-ember-1.1:free",
  "liquid/lfm-3-1.7b:free",
] as const;

export function isGuaranteedFreeOpenRouterModel(modelId: string): boolean {
  const trimmed = modelId.trim();
  return trimmed === "openrouter/free" || trimmed.endsWith(":free");
}

function formatOpenRouterError(status: number, bodyText: string): Error {
  if (status === 402) {
    return new Error(
      "OpenRouter solicitó saldo para esta ruta; Vokai bloqueó la solicitud para mantener gasto USD 0.",
    );
  }
  if (status === 429) {
    return new Error(
      "Se alcanzó el límite temporal gratuito de OpenRouter. Espera unos segundos o cambia de proveedor.",
    );
  }
  if (status === 401 || status === 403) {
    return new Error("La clave de OpenRouter no es válida o fue revocada.");
  }
  if (status === 404) {
    return new Error(
      "El modelo gratuito seleccionado en OpenRouter no está disponible ahora.",
    );
  }
  if (bodyText.includes("No endpoints found")) {
    return new Error(
      "No hay rutas gratuitas activas con salida estructurada para ese modelo.",
    );
  }
  return new Error(`OpenRouter respondió con error HTTP ${status}.`);
}

export async function checkOpenRouterConnection(apiKey: string, model: string) {
  const started = performance.now();
  const targetModel = model.trim() || "openrouter/free";
  if (!isGuaranteedFreeOpenRouterModel(targetModel)) {
    return {
      connected: false,
      latencyMs: 0,
      message:
        "Solo se permiten modelos gratuitos (:free o openrouter/free) para garantizar presupuesto USD 0.",
    };
  }
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    return {
      connected: false,
      latencyMs: 0,
      message: "Falta configurar la clave de OpenRouter.",
    };
  }

  try {
    const response = await fetch("https://openrouter.ai/api/v1/auth/key", {
      headers: { Authorization: `Bearer ${cleanKey}` },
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
        message: formatOpenRouterError(response.status, text).message,
      };
    }
    return {
      connected: true,
      latencyMs,
      message: `Conectado a OpenRouter (${targetModel} · sin costo por token).`,
    };
  } catch (error) {
    return {
      connected: false,
      latencyMs: Math.round(performance.now() - started),
      message:
        error instanceof Error
          ? error.message
          : "No se pudo verificar la conexión con OpenRouter.",
    };
  }
}

export async function listLiveFreeOpenRouterModels(signal: AbortSignal) {
  const response = await fetch("https://openrouter.ai/api/v1/models", {
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
    redirect: "error",
    cache: "no-store",
  });
  if (!response.ok) return [...OPENROUTER_FREE_MODELS];
  const parsed = z
    .object({
      data: z.array(
        z.object({
          id: z.string(),
          pricing: z
            .object({
              prompt: z.string().optional(),
              completion: z.string().optional(),
            })
            .optional(),
          supported_parameters: z.array(z.string()).optional(),
        }),
      ),
    })
    .safeParse(await response.json());
  if (!parsed.success) return [...OPENROUTER_FREE_MODELS];

  const models = parsed.data.data
    .filter(
      (item) =>
        isGuaranteedFreeOpenRouterModel(item.id) &&
        item.pricing?.prompt === "0" &&
        item.pricing?.completion === "0" &&
        (item.supported_parameters?.includes("structured_outputs") ||
          item.id === "openrouter/free"),
    )
    .map((item) => item.id);
  return models.length ? models.slice(0, 12) : [...OPENROUTER_FREE_MODELS];
}

export function createOpenRouterProvider(
  apiKey: string,
  model = "openrouter/free",
): LanguageModelProvider {
  const targetModel = model.trim() || "openrouter/free";

  return {
    id: "openrouter",
    capabilities: ["structuredOutput", "textGeneration"],
    requiresApiKey: true,
    billingMode: "free-tier",

    async generate({ instructions, data, outputSchema }, signal) {
      if (!isGuaranteedFreeOpenRouterModel(targetModel)) {
        throw new Error(
          "Solo se permiten modelos :free o openrouter/free para mantener gasto USD 0.",
        );
      }
      if (!apiKey.trim()) {
        throw new Error(
          "Falta la clave de OpenRouter. Configúrala en Ajustes o OPENROUTER_API_KEY.",
        );
      }

      const call = async (useStrictJsonSchema: boolean) => {
        const systemContent = useStrictJsonSchema
          ? instructions
          : `${instructions}\nReturn strictly valid JSON conforming to this JSON schema: ${JSON.stringify(outputSchema)}`;
        const response = await fetch(
          "https://openrouter.ai/api/v1/chat/completions",
          {
            method: "POST",
            signal,
            redirect: "error",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${apiKey.trim()}`,
              "HTTP-Referer": "https://github.com/DayronBrusRojas/vokai",
              "X-Title": "Vokai",
            },
            body: JSON.stringify({
              model: targetModel,
              temperature: 0.15,
              max_tokens: 3000,
              messages: [
                { role: "system", content: systemContent },
                { role: "user", content: JSON.stringify(data) },
              ],
              response_format: useStrictJsonSchema
                ? {
                    type: "json_schema",
                    json_schema: {
                      name: "vokai_result",
                      strict: true,
                      schema: outputSchema,
                    },
                  }
                : { type: "json_object" },
            }),
          },
        );
        if (!response.ok) {
          const text = await response.text().catch(() => "");
          if (useStrictJsonSchema && response.status === 400) {
            return null;
          }
          throw formatOpenRouterError(response.status, text);
        }
        const parsed = z
          .object({
            choices: z
              .array(
                z.object({
                  finish_reason: z.string().nullable().optional(),
                  message: z.object({ content: z.string() }),
                }),
              )
              .min(1),
          })
          .parse(await response.json());
        const choice = parsed.choices[0];
        if (choice.finish_reason === "length") {
          throw new Error("El modelo agotó el límite de salida.");
        }
        const raw = choice.message.content
          .trim()
          .replace(/^```json\s*/i, "")
          .replace(/^```\s*/i, "")
          .replace(/\s*```$/, "");
        return JSON.parse(raw);
      };

      const strictResult = await call(true);
      if (strictResult !== null) return strictResult;
      return call(false);
    },
  };
}
