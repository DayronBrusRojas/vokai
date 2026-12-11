import { z } from "zod";
import { sameSiteWrite, fail } from "../../../src/http/session";
import { listLiveFreeOpenRouterModels } from "../../../src/providers/openrouter";
import {
  getProviderCatalog,
  testImageGeneratorConnection,
  testProviderConnection,
} from "../../../src/providers/registry";
import {
  imageGeneratorModeSchema,
  providerIdSchema,
  updateProviderConfig,
} from "../../../src/storage/settings";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const catalog = await getProviderCatalog();
  const active = catalog.providers.find((p) => p.id === catalog.activeProvider);
  const status = await testProviderConnection(
    catalog.activeProvider,
    active?.selectedModel,
  );
  let openrouterFreeModels: string[] | undefined;
  if (url.searchParams.get("models") === "openrouter") {
    openrouterFreeModels = await listLiveFreeOpenRouterModels(
      AbortSignal.timeout(8000),
    ).catch(() => undefined);
  }
  return Response.json({
    ...catalog,
    id: catalog.activeProvider,
    model: active?.selectedModel ?? "",
    connected: status.connected,
    status,
    ...(openrouterFreeModels ? { openrouterFreeModels } : {}),
  });
}

const postSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"),
    providerId: providerIdSchema,
    model: z.string().trim().min(1).max(160).optional(),
    apiKey: z.string().trim().max(300).optional(),
  }),
  z.object({
    action: z.literal("test"),
    providerId: providerIdSchema,
    model: z.string().trim().max(160).optional(),
    apiKey: z.string().trim().max(300).optional(),
  }),
  z.object({
    action: z.literal("clearKey"),
    providerId: providerIdSchema,
  }),
  z.object({
    action: z.literal("saveImageSettings"),
    mode: imageGeneratorModeSchema.optional(),
    endpoint: z.string().trim().max(300).optional(),
    model: z.string().trim().max(160).optional(),
    accountId: z.string().trim().max(120).optional(),
    apiKey: z.string().trim().max(300).optional(),
    clearApiKey: z.boolean().optional(),
    pexelsKey: z.string().trim().max(300).optional(),
    pixabayKey: z.string().trim().max(300).optional(),
    clearPexelsKey: z.boolean().optional(),
    clearPixabayKey: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("testImageGenerator"),
    mode: imageGeneratorModeSchema,
    endpoint: z.string().trim().max(300).optional(),
    model: z.string().trim().max(160).optional(),
    accountId: z.string().trim().max(120).optional(),
    apiKey: z.string().trim().max(300).optional(),
  }),
]);

export async function POST(request: Request) {
  if (!sameSiteWrite(request)) return fail("Solicitud externa rechazada.", 403);
  const parsed = postSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Revisa los datos del proveedor.");
  const body = parsed.data;
  try {
    if (body.action === "save") {
      await updateProviderConfig({
        activeProvider: body.providerId,
        model: body.model,
        apiKey: body.apiKey,
      });
      const status = await testProviderConnection(
        body.providerId,
        body.model,
        body.apiKey,
      );
      const catalog = await getProviderCatalog();
      return Response.json({ catalog, status });
    }
    if (body.action === "clearKey") {
      await updateProviderConfig({ clearApiKey: body.providerId });
      const catalog = await getProviderCatalog();
      return Response.json({ catalog });
    }
    if (body.action === "saveImageSettings") {
      await updateProviderConfig({
        ...(body.mode
          ? {
              imageGenerator: {
                mode: body.mode,
                endpoint: body.endpoint,
                model: body.model,
                accountId: body.accountId,
                apiKey: body.apiKey,
                clearApiKey: body.clearApiKey,
              },
            }
          : {}),
        imageSearch: {
          pexelsKey: body.pexelsKey,
          pixabayKey: body.pixabayKey,
          clearPexelsKey: body.clearPexelsKey,
          clearPixabayKey: body.clearPixabayKey,
        },
      });
      const catalog = await getProviderCatalog();
      const imageStatus = await testImageGeneratorConnection();
      return Response.json({ catalog, imageStatus });
    }
    if (body.action === "testImageGenerator") {
      const imageStatus = await testImageGeneratorConnection(body);
      return Response.json({ imageStatus });
    }
    const status = await testProviderConnection(
      body.providerId,
      body.model,
      body.apiKey,
    );
    return Response.json({ status });
  } catch (error) {
    return fail(
      error instanceof Error
        ? error.message
        : "No se pudo actualizar la configuración del proveedor.",
      400,
    );
  }
}
