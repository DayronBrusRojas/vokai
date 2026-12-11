import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join, resolve } from "node:path";
import { z } from "zod";

export const providerIdSchema = z.enum(["llama.cpp", "gemini", "openrouter"]);
export type ProviderId = z.infer<typeof providerIdSchema>;

export const imageGeneratorModeSchema = z.enum([
  "none",
  "local-http",
  "cloudflare-workers-ai",
  "huggingface-free",
]);
export type ImageGeneratorMode = z.infer<typeof imageGeneratorModeSchema>;

const storedConfigSchema = z.object({
  activeProvider: providerIdSchema.default("llama.cpp"),
  models: z
    .object({
      "llama.cpp": z.string().max(160).optional(),
      gemini: z.string().max(160).optional(),
      openrouter: z.string().max(160).optional(),
    })
    .default({}),
  keys: z
    .object({
      gemini: z.string().max(300).optional(),
      openrouter: z.string().max(300).optional(),
    })
    .default({}),
  imageGenerator: z
    .object({
      mode: imageGeneratorModeSchema.default("none"),
      endpoint: z.string().max(300).optional(),
      model: z.string().max(160).optional(),
      accountId: z.string().max(120).optional(),
      apiKey: z.string().max(300).optional(),
    })
    .default({ mode: "none" }),
  imageSearch: z
    .object({
      pexelsKey: z.string().max(300).optional(),
      pixabayKey: z.string().max(300).optional(),
    })
    .default({}),
});

export type StoredProviderConfig = z.infer<typeof storedConfigSchema>;

export function configPath() {
  return join(
    resolve(process.env.APP_DATA_DIR || "./data/local"),
    "provider-config.json",
  );
}

export function isProviderConfigLocked() {
  return process.env.VOKAI_LOCK_PROVIDER_CONFIG === "1";
}

export async function readProviderConfig(): Promise<StoredProviderConfig> {
  const defaultProvider = providerIdSchema.safeParse(
    process.env.VOKAI_PROVIDER,
  );
  const defaultImageMode = imageGeneratorModeSchema.safeParse(
    process.env.VOKAI_IMAGE_GENERATOR,
  );
  const envDefaults: StoredProviderConfig = {
    activeProvider: defaultProvider.success
      ? defaultProvider.data
      : "llama.cpp",
    models: {
      "llama.cpp": process.env.VOKAI_LLM_MODEL || "qwen3-4b-q4",
      gemini: process.env.GEMINI_MODEL || "gemini-2.5-flash",
      openrouter: process.env.OPENROUTER_MODEL || "openrouter/free",
    },
    keys: {
      gemini: process.env.GEMINI_API_KEY?.trim() || undefined,
      openrouter: process.env.OPENROUTER_API_KEY?.trim() || undefined,
    },
    imageGenerator: {
      mode: defaultImageMode.success
        ? defaultImageMode.data
        : process.env.VOKAI_IMAGE_GEN_URL?.trim()
          ? "local-http"
          : "none",
      endpoint: process.env.VOKAI_IMAGE_GEN_URL?.trim() || undefined,
      model: process.env.VOKAI_IMAGE_GEN_MODEL?.trim() || undefined,
      accountId: process.env.CLOUDFLARE_ACCOUNT_ID?.trim() || undefined,
      apiKey:
        process.env.CLOUDFLARE_API_TOKEN?.trim() ||
        process.env.HUGGINGFACE_API_KEY?.trim() ||
        undefined,
    },
    imageSearch: {
      pexelsKey: process.env.PEXELS_API_KEY?.trim() || undefined,
      pixabayKey: process.env.PIXABAY_API_KEY?.trim() || undefined,
    },
  };

  try {
    const raw = await readFile(configPath(), "utf8");
    const parsed = storedConfigSchema.parse(JSON.parse(raw));
    return {
      activeProvider: parsed.activeProvider ?? envDefaults.activeProvider,
      models: {
        "llama.cpp":
          parsed.models["llama.cpp"] || envDefaults.models["llama.cpp"],
        gemini: parsed.models.gemini || envDefaults.models.gemini,
        openrouter: parsed.models.openrouter || envDefaults.models.openrouter,
      },
      keys: {
        gemini: parsed.keys.gemini || envDefaults.keys.gemini,
        openrouter: parsed.keys.openrouter || envDefaults.keys.openrouter,
      },
      imageGenerator: {
        mode: parsed.imageGenerator?.mode ?? envDefaults.imageGenerator.mode,
        endpoint:
          parsed.imageGenerator?.endpoint ||
          envDefaults.imageGenerator.endpoint,
        model: parsed.imageGenerator?.model || envDefaults.imageGenerator.model,
        accountId:
          parsed.imageGenerator?.accountId ||
          envDefaults.imageGenerator.accountId,
        apiKey:
          parsed.imageGenerator?.apiKey || envDefaults.imageGenerator.apiKey,
      },
      imageSearch: {
        pexelsKey:
          parsed.imageSearch?.pexelsKey || envDefaults.imageSearch.pexelsKey,
        pixabayKey:
          parsed.imageSearch?.pixabayKey || envDefaults.imageSearch.pixabayKey,
      },
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return envDefaults;
    }
    return envDefaults;
  }
}

export async function updateProviderConfig(patch: {
  activeProvider?: ProviderId;
  model?: string;
  apiKey?: string;
  clearApiKey?: ProviderId;
  imageGenerator?: {
    mode: ImageGeneratorMode;
    endpoint?: string;
    model?: string;
    accountId?: string;
    apiKey?: string;
    clearApiKey?: boolean;
  };
  imageSearch?: {
    pexelsKey?: string;
    pixabayKey?: string;
    clearPexelsKey?: boolean;
    clearPixabayKey?: boolean;
  };
}): Promise<StoredProviderConfig> {
  if (isProviderConfigLocked()) {
    throw new Error(
      "La configuración del proveedor está bloqueada por el operador (VOKAI_LOCK_PROVIDER_CONFIG=1).",
    );
  }
  const dir = resolve(process.env.APP_DATA_DIR || "./data/local");
  await mkdir(dir, { recursive: true });

  let persisted: StoredProviderConfig = {
    activeProvider: "llama.cpp",
    models: {},
    keys: {},
    imageGenerator: { mode: "none" },
    imageSearch: {},
  };
  try {
    persisted = storedConfigSchema.parse(
      JSON.parse(await readFile(configPath(), "utf8")),
    );
  } catch {
    const current = await readProviderConfig();
    persisted = {
      activeProvider: current.activeProvider,
      models: { ...current.models },
      keys: {},
      imageGenerator: { mode: current.imageGenerator.mode },
      imageSearch: {},
    };
  }

  const targetProvider = patch.activeProvider ?? persisted.activeProvider;
  persisted.activeProvider = targetProvider;
  if (patch.model?.trim()) {
    persisted.models[targetProvider] = patch.model.trim();
  }
  if (patch.apiKey?.trim() && targetProvider !== "llama.cpp") {
    persisted.keys[targetProvider] = patch.apiKey.trim();
  }
  if (patch.clearApiKey && patch.clearApiKey !== "llama.cpp") {
    delete persisted.keys[patch.clearApiKey];
  }
  if (patch.imageGenerator) {
    persisted.imageGenerator = {
      ...persisted.imageGenerator,
      mode: patch.imageGenerator.mode,
      ...(patch.imageGenerator.endpoint !== undefined
        ? { endpoint: patch.imageGenerator.endpoint.trim() || undefined }
        : {}),
      ...(patch.imageGenerator.model !== undefined
        ? { model: patch.imageGenerator.model.trim() || undefined }
        : {}),
      ...(patch.imageGenerator.accountId !== undefined
        ? { accountId: patch.imageGenerator.accountId.trim() || undefined }
        : {}),
      ...(patch.imageGenerator.apiKey?.trim()
        ? { apiKey: patch.imageGenerator.apiKey.trim() }
        : {}),
    };
    if (patch.imageGenerator.clearApiKey) {
      delete persisted.imageGenerator.apiKey;
    }
  }
  if (patch.imageSearch) {
    if (patch.imageSearch.pexelsKey?.trim()) {
      persisted.imageSearch.pexelsKey = patch.imageSearch.pexelsKey.trim();
    }
    if (patch.imageSearch.clearPexelsKey) {
      delete persisted.imageSearch.pexelsKey;
    }
    if (patch.imageSearch.pixabayKey?.trim()) {
      persisted.imageSearch.pixabayKey = patch.imageSearch.pixabayKey.trim();
    }
    if (patch.imageSearch.clearPixabayKey) {
      delete persisted.imageSearch.pixabayKey;
    }
  }

  const path = configPath();
  const temp = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, JSON.stringify(persisted, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
    await rename(temp, path);
  } finally {
    await rm(temp, { force: true });
  }
  return readProviderConfig();
}

export function maskKeyHint(key?: string): string | null {
  if (!key?.trim()) return null;
  const trimmed = key.trim();
  if (trimmed.length <= 6) return "••••";
  return "••••" + trimmed.slice(-4);
}
