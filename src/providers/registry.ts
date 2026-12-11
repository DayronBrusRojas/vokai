import {
  providerOrder,
  type Capability,
  type ImageGenerationProvider,
  type ImageSearchProvider,
  type LanguageModelProvider,
  type VisionProvider,
} from "../domain/providers.ts";
import {
  isProviderConfigLocked,
  maskKeyHint,
  readProviderConfig,
  type ImageGeneratorMode,
  type ProviderId,
} from "../storage/settings.ts";
import { commonsSearch } from "./commons.ts";
import {
  checkGeminiConnection,
  createGeminiProvider,
  GEMINI_FREE_MODELS,
} from "./gemini.ts";
import {
  checkImageGeneratorConnection,
  createImageGenerationProvider,
} from "./image-gen.ts";
import { checkModel, localModel, modelName } from "./local-model.ts";
import {
  checkOpenRouterConnection,
  createOpenRouterProvider,
  OPENROUTER_FREE_MODELS,
} from "./openrouter.ts";
import { openverseSearch } from "./openverse.ts";
import { pexelsSearch } from "./pexels.ts";
import { pixabaySearch } from "./pixabay.ts";
import { wikipediaImageSearch } from "./wikipedia.ts";

export interface ProviderDescriptor {
  id: ProviderId;
  name: string;
  description: string;
  billingMode: "local" | "free-tier";
  requiresApiKey: boolean;
  keyConfigured: boolean;
  keyHint: string | null;
  selectedModel: string;
  models: string[];
  capabilities: Capability[];
  setupHint: string;
  setupUrl?: string;
  envVar?: string;
}

export function getImageSearchProviders(): ImageSearchProvider[] {
  return [
    wikipediaImageSearch,
    commonsSearch,
    openverseSearch,
    pexelsSearch,
    pixabaySearch,
  ];
}

export async function resolveActiveProviders(): Promise<{
  providerId: ProviderId;
  model: string;
  languageModel: LanguageModelProvider | undefined;
  vision: VisionProvider | undefined;
  imageGenerator: ImageGenerationProvider | undefined;
}> {
  const config = await readProviderConfig();
  const candidates: LanguageModelProvider[] = [localModel];
  let vision: VisionProvider | undefined;

  if (config.keys.gemini) {
    const gem = createGeminiProvider(
      config.keys.gemini,
      config.models.gemini || "gemini-2.5-flash",
    );
    candidates.push(gem);
    vision = gem;
  }
  if (config.keys.openrouter) {
    candidates.push(
      createOpenRouterProvider(
        config.keys.openrouter,
        config.models.openrouter || "openrouter/free",
      ),
    );
  }

  const [selected] = providerOrder(candidates, {
    ids: [config.activeProvider],
    capabilities: ["textGeneration", "structuredOutput"],
    allowExistingPlan: false,
  });

  const activeModel =
    config.activeProvider === "llama.cpp"
      ? config.models["llama.cpp"] || modelName()
      : config.activeProvider === "gemini"
        ? config.models.gemini || "gemini-2.5-flash"
        : config.models.openrouter || "openrouter/free";

  const imageGenerator = createImageGenerationProvider(config.imageGenerator);

  return {
    providerId: config.activeProvider,
    model: activeModel,
    languageModel: selected,
    vision,
    imageGenerator,
  };
}

export interface ImageSettingsSummary {
  generator: {
    mode: ImageGeneratorMode;
    endpoint?: string;
    model?: string;
    accountId?: string;
    keyConfigured: boolean;
    keyHint: string | null;
    status: {
      mode: ImageGeneratorMode;
      configured: boolean;
      connected: boolean;
      message: string;
    };
  };
  searchSources: Array<{
    id: string;
    label: string;
    requiresApiKey: boolean;
    configured: boolean;
    keyHint: string | null;
    envVar?: string;
  }>;
}

export async function getProviderCatalog(): Promise<{
  activeProvider: ProviderId;
  locked: boolean;
  providers: ProviderDescriptor[];
  imageSettings: ImageSettingsSummary;
}> {
  const config = await readProviderConfig();
  const generatorStatus = await checkImageGeneratorConnection(
    config.imageGenerator,
  );
  return {
    activeProvider: config.activeProvider,
    locked: isProviderConfigLocked(),
    imageSettings: {
      generator: {
        mode: config.imageGenerator.mode,
        endpoint: config.imageGenerator.endpoint,
        model: config.imageGenerator.model,
        accountId: config.imageGenerator.accountId,
        keyConfigured: Boolean(config.imageGenerator.apiKey),
        keyHint: maskKeyHint(config.imageGenerator.apiKey),
        status: generatorStatus,
      },
      searchSources: [
        {
          id: "commons",
          label: "Wikimedia Commons",
          requiresApiKey: false,
          configured: true,
          keyHint: null,
        },
        {
          id: "wikipedia",
          label: "Wikipedia PageImages",
          requiresApiKey: false,
          configured: true,
          keyHint: null,
        },
        {
          id: "openverse",
          label: "Openverse",
          requiresApiKey: false,
          configured: true,
          keyHint: null,
        },
        {
          id: "pexels",
          label: "Pexels API",
          requiresApiKey: true,
          configured: Boolean(config.imageSearch.pexelsKey),
          keyHint: maskKeyHint(config.imageSearch.pexelsKey),
          envVar: "PEXELS_API_KEY",
        },
        {
          id: "pixabay",
          label: "Pixabay API",
          requiresApiKey: true,
          configured: Boolean(config.imageSearch.pixabayKey),
          keyHint: maskKeyHint(config.imageSearch.pixabayKey),
          envVar: "PIXABAY_API_KEY",
        },
      ],
    },
    providers: [
      {
        id: "llama.cpp",
        name: "llama.cpp (Local)",
        description:
          "Ejecución local sin clave ni envío de texto a terceros. Ideal para pruebas privadas.",
        billingMode: "local",
        requiresApiKey: false,
        keyConfigured: true,
        keyHint: null,
        selectedModel: config.models["llama.cpp"] || modelName(),
        models: [modelName(), "qwen3-4b-q4", "vokai-local"].filter(
          (v, idx, arr) => arr.indexOf(v) === idx,
        ),
        capabilities: [...localModel.capabilities],
        setupHint:
          "Ejecuta llama-server en el equipo u operador (VOKAI_LLM_URL y VOKAI_LLM_MODEL).",
      },
      {
        id: "gemini",
        name: "Gemini Developer API (Gratuito)",
        description:
          "API oficial de Google AI Studio con cuota gratuita sin facturación, salida estructurada y evaluación visual.",
        billingMode: "free-tier",
        requiresApiKey: true,
        keyConfigured: Boolean(config.keys.gemini),
        keyHint: maskKeyHint(config.keys.gemini),
        selectedModel: config.models.gemini || "gemini-2.5-flash",
        models: [...GEMINI_FREE_MODELS],
        capabilities: ["structuredOutput", "textGeneration", "vision"],
        setupHint:
          "Crea una clave gratuita en Google AI Studio sin activar facturación y guárdala en GEMINI_API_KEY o aquí.",
        setupUrl: "https://aistudio.google.com/apikey",
        envVar: "GEMINI_API_KEY",
      },
      {
        id: "openrouter",
        name: "OpenRouter (:free)",
        description:
          "Acceso gratuito restringido exclusivamente a modelos con tarifa cero (:free y openrouter/free).",
        billingMode: "free-tier",
        requiresApiKey: true,
        keyConfigured: Boolean(config.keys.openrouter),
        keyHint: maskKeyHint(config.keys.openrouter),
        selectedModel: config.models.openrouter || "openrouter/free",
        models: [...OPENROUTER_FREE_MODELS],
        capabilities: ["structuredOutput", "textGeneration"],
        setupHint:
          "Crea una API key gratuita en OpenRouter sin saldo y selecciona un modelo :free u openrouter/free.",
        setupUrl: "https://openrouter.ai/settings/keys",
        envVar: "OPENROUTER_API_KEY",
      },
    ],
  };
}

export async function testProviderConnection(
  providerId: ProviderId,
  model?: string,
  overrideKey?: string,
) {
  const config = await readProviderConfig();
  if (providerId === "llama.cpp") {
    const started = performance.now();
    const ok = await checkModel().catch(() => false);
    const activeModel =
      model?.trim() || config.models["llama.cpp"] || modelName();
    return {
      providerId,
      model: activeModel,
      connected: ok,
      latencyMs: Math.round(performance.now() - started),
      message: ok
        ? `Servidor llama.cpp activo con el modelo ${activeModel}.`
        : `No se detectó el modelo ${activeModel} en ${process.env.VOKAI_LLM_URL || "http://127.0.0.1:8081"}.`,
    };
  }
  if (providerId === "gemini") {
    const targetModel =
      model?.trim() || config.models.gemini || "gemini-2.5-flash";
    const key = overrideKey?.trim() || config.keys.gemini || "";
    const result = await checkGeminiConnection(key, targetModel);
    return { providerId, model: targetModel, ...result };
  }
  const targetModel =
    model?.trim() || config.models.openrouter || "openrouter/free";
  const key = overrideKey?.trim() || config.keys.openrouter || "";
  const result = await checkOpenRouterConnection(key, targetModel);
  return { providerId, model: targetModel, ...result };
}

export async function testImageGeneratorConnection(override?: {
  mode: ImageGeneratorMode;
  endpoint?: string;
  model?: string;
  accountId?: string;
  apiKey?: string;
}) {
  const config = await readProviderConfig();
  return checkImageGeneratorConnection({
    mode: override?.mode ?? config.imageGenerator.mode,
    endpoint: override?.endpoint ?? config.imageGenerator.endpoint,
    model: override?.model ?? config.imageGenerator.model,
    accountId: override?.accountId ?? config.imageGenerator.accountId,
    apiKey: override?.apiKey?.trim() || config.imageGenerator.apiKey,
  });
}
