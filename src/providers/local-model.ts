import { z } from "zod";
import type { LanguageModelProvider } from "../domain/providers.ts";

export function localModelUrl() {
  const url = new URL(process.env.VOKAI_LLM_URL || "http://127.0.0.1:8081");
  // This is server operator configuration. Browsers cannot supply endpoints or secrets.
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  ) {
    throw new Error("Configuración del proveedor inválida");
  }
  return url;
}
export const modelName = () => process.env.VOKAI_LLM_MODEL || "qwen3-4b-q4";
export async function checkModel() {
  const reply = await fetch(new URL("/v1/models", localModelUrl()), {
    signal: AbortSignal.timeout(5000),
    redirect: "error",
    cache: "no-store",
  });
  if (!reply.ok) return false;
  const models = z
    .object({ data: z.array(z.object({ id: z.string() })) })
    .parse(await reply.json());
  return models.data.some((item) => item.id === modelName());
}

export const localModel: LanguageModelProvider = {
  id: "llama.cpp",
  capabilities: ["structuredOutput", "textGeneration", "localExecution"],
  billingMode: "local",
  requiresApiKey: false,
  async generate({ instructions, data, outputSchema }, signal) {
    const response = await fetch(
      new URL("/v1/chat/completions", localModelUrl()),
      {
        method: "POST",
        signal,
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: modelName(),
          temperature: 0.15,
          max_tokens: 2500,
          messages: [
            { role: "system", content: instructions },
            { role: "user", content: JSON.stringify(data) },
          ],
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "vokai_result",
              strict: true,
              schema: outputSchema,
            },
          },
        }),
      },
    );
    if (!response.ok)
      throw new Error(
        "El modelo local no respondió correctamente (HTTP " +
          response.status +
          ").",
      );
    const parsed = z
      .object({
        choices: z
          .array(
            z.object({
              finish_reason: z.string().nullable(),
              message: z.object({ content: z.string() }),
            }),
          )
          .min(1),
      })
      .parse(await response.json());
    const choice = parsed.choices[0];
    if (choice.finish_reason === "length")
      throw new Error("El modelo agotó el límite de salida.");
    return JSON.parse(choice.message.content);
  },
};
