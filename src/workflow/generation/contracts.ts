import type { ImageAsset } from "../../domain/contracts.ts";
import type {
  DeckMetrics,
  DeckProgress,
  GenerationPlan,
  StudyCard,
} from "../../domain/decks.ts";
import type { AnalyzedDocument } from "../../domain/document.ts";
import type {
  ImageGenerationProvider,
  ImageSearchProvider,
  LanguageModelProvider,
  VisionProvider,
} from "../../domain/providers.ts";
import type { renderSpeech } from "../../providers/kokoro.ts";

export interface GenerateHooks {
  analysis?: AnalyzedDocument;
  sourceAnalysisMs?: number;
  destinationCards?: StudyCard[];
  existingCards?: StudyCard[];
  previousMetrics?: DeckMetrics;
  retryCandidates?: string[];
  plan?: GenerationPlan;
  savePlan?: (plan: GenerationPlan) => Promise<void>;
  saveMedia?: (
    stage: "images" | "audio",
    progress: DeckProgress,
    card: StudyCard,
  ) => Promise<void>;
  getApprovedVisual?: (senseId: string) => Promise<ImageAsset | undefined>;
  saveApprovedVisual?: (senseId: string, asset: ImageAsset) => Promise<void>;
  languageModel?: LanguageModelProvider;
  searches?: ImageSearchProvider[];
  imageGenerator?: ImageGenerationProvider;
  vision?: VisionProvider;
  skipAudio?: boolean;
  knownReadingSenses?: ReadonlySet<string>;
  renderAudio?: typeof renderSpeech;
  now?: number;
  mediaMaxAttempts?: number;
}

type MediaWork = NonNullable<DeckProgress["mediaWork"]>;
type CompleteResource = (
  card: StudyCard,
  medium: "image" | "audio",
) => Promise<void>;

export interface MediaBatch {
  pending: StudyCard[];
  hooks: GenerateHooks | undefined;
  signal: AbortSignal;
  metrics: DeckMetrics;
  mediaWork: MediaWork;
  elapsed: () => number;
  markResource: CompleteResource;
  now: number;
  mediaMaxAttempts: number;
}
