import {
  imageSchema,
  type Card,
  type ImageAsset,
  type VisualDirection,
} from "../../domain/contracts.ts";
import {
  studyCardSchema,
  type StudyCard,
  type VisualResolution,
} from "../../domain/decks.ts";
import { database } from "../database.ts";
import { computeAudioStatus, inDeck } from "./types.ts";

export async function getApprovedVisual(
  owner: string,
  senseId: string,
): Promise<ImageAsset | undefined> {
  try {
    const {
      rows: [row],
    } = await database().query<{ asset: unknown }>(
      "SELECT asset FROM vokai_approved_visual WHERE owner_id=$1 AND sense_id=$2",
      [owner, senseId],
    );
    if (!row) return undefined;
    const parsed = imageSchema.safeParse(row.asset);
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

export async function saveApprovedVisual(
  owner: string,
  senseId: string,
  asset: ImageAsset,
) {
  try {
    const valid = imageSchema.parse(asset);
    await database().query(
      `INSERT INTO vokai_approved_visual(owner_id, sense_id, asset, updated_at)
       VALUES ($1, $2, $3::jsonb, now())
       ON CONFLICT (owner_id, sense_id) DO UPDATE SET asset=excluded.asset, updated_at=now()`,
      [owner, senseId, JSON.stringify(valid)],
    );
  } catch {
    /* Non-fatal if migration not yet applied or schema mismatch */
  }
}

export async function updateCardImage(
  owner: string,
  deck: string,
  id: string,
  patch: {
    image?: ImageAsset;
    imageStatus: StudyCard["imageStatus"];
    imageResolution?: VisualResolution;
    visualCandidates?: ImageAsset[];
    visual?: VisualDirection;
  },
) {
  const updated = await inDeck(owner, deck, async (client, cards) => {
    const index = cards.findIndex((card) => card.id === id);
    const current = cards[index];
    if (!current) return undefined;
    cards[index] = studyCardSchema.parse({
      ...current,
      image: patch.image,
      imageStatus: patch.imageStatus,
      imageResolution: patch.imageResolution ?? current.imageResolution,
      visualCandidates: patch.visualCandidates ?? current.visualCandidates,
      visual: patch.visual ?? current.visual,
      revision: current.revision + 1,
    });
    await client.query(
      "UPDATE vokai_deck SET cards=$3 WHERE owner_id=$1 AND id=$2",
      [owner, deck, JSON.stringify(cards)],
    );
    return cards[index];
  });
  if (updated && patch.imageStatus === "attached" && patch.image) {
    await saveApprovedVisual(owner, updated.senseId, patch.image);
  }
  return updated;
}

export async function updateCardAudio(
  owner: string,
  deck: string,
  id: string,
  newClips: NonNullable<Card["audio"]>,
  replaceAll = false,
) {
  return inDeck(owner, deck, async (client, cards) => {
    const index = cards.findIndex((card) => card.id === id);
    const current = cards[index];
    if (!current) return undefined;
    const merged = replaceAll ? [...newClips] : [...(current.audio ?? [])];
    if (!replaceAll) {
      for (const clip of newClips) {
        const existingIndex = merged.findIndex(
          (item) =>
            item.role === clip.role &&
            (item.exampleIndex ?? 0) === (clip.exampleIndex ?? 0),
        );
        if (existingIndex >= 0) merged[existingIndex] = clip;
        else merged.push(clip);
      }
    }
    cards[index] = studyCardSchema.parse({
      ...current,
      audio: merged,
      audioStatus: computeAudioStatus(merged),
      revision: current.revision + 1,
    });
    await client.query(
      "UPDATE vokai_deck SET cards=$3 WHERE owner_id=$1 AND id=$2",
      [owner, deck, JSON.stringify(cards)],
    );
    return cards[index];
  });
}
