import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import {
  cardSchema,
  imageSchema,
  type Card,
  type ImageAsset,
  type VisualDirection,
} from "../domain/contracts.ts";
import {
  createDeckSchema,
  studyCardSchema,
  type DeckDetail,
  type DeckInput,
  type DeckProgress,
  type DeckSummary,
  type EditCard,
  type Rating,
  type Stage,
  type StudyCard,
} from "../domain/decks.ts";
import { nextReview } from "../domain/review.ts";

export function database() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
  const context = globalThis as typeof globalThis & { vokaiPool?: Pool };
  return (context.vokaiPool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 5,
    connectionTimeoutMillis: 5000,
  }));
}

type Row = {
  id: string;
  owner_id: string;
  input: DeckInput;
  stage: Stage;
  progress: DeckProgress;
  cards: StudyCard[];
  source_url: string | null;
  error: string | null;
  due_ids: string[];
  new_ids: string[];
};

export type Job = {
  ownerId: string;
  id: string;
  input: DeckInput;
  token: string;
  existingCards: StudyCard[];
  sourceUrl: string | null;
};

const dueIds = `ARRAY(SELECT card->>'id' FROM jsonb_array_elements(d.cards) card
  WHERE NOT EXISTS (SELECT 1 FROM vokai_review_state r
    WHERE r.owner_id=d.owner_id AND r.deck_id=d.id AND r.card_id::text=card->>'id' AND r.due_at > now())) AS due_ids`;

const newIds = `ARRAY(SELECT card->>'id' FROM jsonb_array_elements(d.cards) card
  WHERE NOT EXISTS (SELECT 1 FROM vokai_review_state r
    WHERE r.owner_id=d.owner_id AND r.deck_id=d.id AND r.card_id::text=card->>'id')) AS new_ids`;

function summarize(row: Row): DeckSummary {
  return {
    id: row.id,
    title: row.input.title,
    level: row.input.level,
    stage: row.stage,
    progress: row.progress,
    total: row.cards.length,
    newCount: row.new_ids?.length ?? 0,
    due: row.due_ids?.length ?? 0,
    error: row.error,
  };
}

export async function listDecks(owner: string) {
  const { rows } = await database().query<Row>(
    `SELECT d.*, ${dueIds}, ${newIds} FROM vokai_deck d WHERE owner_id=$1 ORDER BY created_at DESC LIMIT 100`,
    [owner],
  );
  return rows.map(summarize);
}

export async function getDeck(
  owner: string,
  id: string,
): Promise<DeckDetail | undefined> {
  const {
    rows: [row],
  } = await database().query<Row>(
    `SELECT d.*, ${dueIds}, ${newIds} FROM vokai_deck d WHERE owner_id=$1 AND id=$2`,
    [owner, id],
  );
  return (
    row && {
      ...summarize(row),
      cards: row.cards,
      sourceUrl: row.source_url,
      dueIds: row.due_ids ?? [],
      newIds: row.new_ids ?? [],
    }
  );
}

export async function enqueue(owner: string, input: DeckInput) {
  await database().query(
    "INSERT INTO vokai_deck(owner_id,id,input) VALUES ($1,$2,$3) ON CONFLICT (owner_id,id) DO NOTHING",
    [owner, input.requestId, JSON.stringify(input)],
  );
  return input.requestId;
}

export async function deleteDeck(owner: string, id: string) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "DELETE FROM vokai_review_event WHERE owner_id=$1 AND deck_id=$2",
      [owner, id],
    );
    await client.query(
      "DELETE FROM vokai_review_state WHERE owner_id=$1 AND deck_id=$2",
      [owner, id],
    );
    const deleted = await client.query(
      "DELETE FROM vokai_deck WHERE owner_id=$1 AND id=$2",
      [owner, id],
    );
    await client.query("COMMIT");
    return Boolean(deleted.rowCount);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function retryDeck(owner: string, id: string) {
  return Boolean(
    (
      await database().query(
        "UPDATE vokai_deck SET stage='queued', error=NULL WHERE owner_id=$1 AND id=$2 AND stage='error'",
        [owner, id],
      )
    ).rowCount,
  );
}

export async function claimJob(): Promise<Job | undefined> {
  const token = randomUUID();
  const {
    rows: [row],
  } = await database().query<Row>(
    `WITH next AS (SELECT owner_id,id FROM vokai_deck
      WHERE stage='queued' OR (lease_until < now() AND stage NOT IN ('completed','error'))
      ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1)
      UPDATE vokai_deck d SET stage='extracting', lease_token=$1, lease_until=now() + interval '3 minutes'
      FROM next WHERE d.owner_id=next.owner_id AND d.id=next.id RETURNING d.*`,
    [token],
  );
  if (!row) return undefined;
  const existingCards = Array.isArray(row.cards) ? row.cards : [];
  return {
    ownerId: row.owner_id,
    id: row.id,
    input: createDeckSchema.parse(row.input),
    token,
    existingCards,
    sourceUrl: row.source_url ?? null,
  };
}

export async function touchJob(
  job: Job,
  stage?: Stage,
  progress?: DeckProgress,
  cards?: StudyCard[],
  sourceUrl?: string | null,
) {
  const result = await database().query(
    `UPDATE vokai_deck
     SET stage=coalesce($4,stage),
         progress=coalesce($5::jsonb,progress),
         cards=coalesce($6::jsonb,cards),
         source_url=coalesce($7,source_url),
         lease_until=now() + interval '3 minutes'
     WHERE owner_id=$1 AND id=$2 AND lease_token=$3`,
    [
      job.ownerId,
      job.id,
      job.token,
      stage ?? null,
      progress ? JSON.stringify(progress) : null,
      cards ? JSON.stringify(cards) : null,
      sourceUrl === undefined ? null : sourceUrl,
    ],
  );
  if (!result.rowCount) throw new Error("Job lease expired");
}

export async function finishJob(
  job: Job,
  result:
    | { cards: StudyCard[]; sourceUrl: string | null; progress?: DeckProgress }
    | { error: string; progress?: DeckProgress; cards?: StudyCard[] },
) {
  const failure = "error" in result;
  await database().query(
    `UPDATE vokai_deck
     SET stage=$4,
         error=$5,
         cards=coalesce($6::jsonb,cards),
         source_url=coalesce($7,source_url),
         progress=coalesce($8::jsonb,progress),
         lease_token=NULL,
         lease_until=NULL
     WHERE owner_id=$1 AND id=$2 AND lease_token=$3`,
    [
      job.ownerId,
      job.id,
      job.token,
      failure ? "error" : "completed",
      failure ? result.error : null,
      result.cards ? JSON.stringify(result.cards) : null,
      failure ? null : result.sourceUrl,
      result.progress ? JSON.stringify(result.progress) : null,
    ],
  );
}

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

export async function inDeck<T>(
  owner: string,
  id: string,
  run: (client: import("pg").PoolClient, cards: StudyCard[]) => Promise<T>,
) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const {
      rows: [row],
    } = await client.query<Row>(
      "SELECT cards FROM vokai_deck WHERE owner_id=$1 AND id=$2 AND stage='completed' FOR UPDATE",
      [owner, id],
    );
    const result = row && (await run(client, row.cards));
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

function computeAudioStatus(audio?: Card["audio"]): StudyCard["audioStatus"] {
  if (!audio?.length) return "unavailable";
  const roles = new Set(audio.map((clip) => clip.role));
  if (roles.has("word") && roles.has("source") && roles.has("example")) {
    return "ready";
  }
  return "partial";
}

export async function updateCard(
  owner: string,
  deck: string,
  id: string,
  edit: EditCard,
) {
  return inDeck(owner, deck, async (client, cards) => {
    const index = cards.findIndex((card) => card.id === id);
    const current = cards[index];
    if (!current) return;
    if (current.revision !== edit.revision) return "conflict";

    const nextExamples = edit.examples?.length
      ? edit.examples
      : edit.example && edit.exampleTranslation
        ? [
            { text: edit.example, translation: edit.exampleTranslation },
            ...current.examples.slice(1),
          ]
        : current.examples;

    const nextWord = edit.originalForm ?? current.originalForm;
    const nextSourceText = edit.sourceText ?? current.evidence.text;
    const originalQuote =
      current.evidence.originalQuote ?? current.evidence.text;

    let nextPhonetics = current.phonetics;
    let nextIpaLabel = current.classification.ipa;
    if (edit.phonetics) {
      const switchedVariant =
        typeof edit.phonetics.selectedVariantIndex === "number" &&
        current.phonetics?.variants?.[edit.phonetics.selectedVariantIndex];
      nextPhonetics = {
        ipa: switchedVariant ? switchedVariant.ipa : edit.phonetics.ipa,
        kokoroIpa: switchedVariant
          ? switchedVariant.kokoroIpa
          : current.phonetics?.kokoroIpa,
        spanishApprox: switchedVariant
          ? switchedVariant.spanishApprox
          : (edit.phonetics.spanishApprox ?? current.phonetics?.spanishApprox),
        syllables: switchedVariant
          ? switchedVariant.syllables
          : (edit.phonetics.syllables ?? current.phonetics?.syllables),
        stressedSyllable: switchedVariant
          ? switchedVariant.stressedSyllable
          : current.phonetics?.stressedSyllable,
        accent: edit.phonetics.accent ?? current.phonetics?.accent ?? "en-US",
        origin: switchedVariant
          ? switchedVariant.origin
          : edit.phonetics.ipa !== current.phonetics?.ipa
            ? "estimate"
            : (current.phonetics?.origin ?? "estimate"),
        verification: switchedVariant
          ? switchedVariant.origin === "source"
            ? "verified"
            : "estimated"
          : edit.phonetics.ipa !== current.phonetics?.ipa
            ? "estimated"
            : (edit.phonetics.verification ??
              current.phonetics?.verification ??
              "estimated"),
        provenance: switchedVariant
          ? current.phonetics?.provenance
          : edit.phonetics.ipa !== current.phonetics?.ipa
            ? {
                source: "Edición manual",
                version: "user-v1",
              }
            : current.phonetics?.provenance,
        variants: current.phonetics?.variants,
        selectedVariantIndex:
          edit.phonetics.selectedVariantIndex ??
          current.phonetics?.selectedVariantIndex,
        matchedByContext: current.phonetics?.matchedByContext,
      };
      nextIpaLabel = {
        origin: "estimate",
        value: nextPhonetics.ipa,
        method: switchedVariant ? "cmudict-variant" : "user-edit",
      };
    }

    const accentChanged =
      edit.phonetics?.accent &&
      edit.phonetics.accent !== current.phonetics?.accent;
    const variantChanged =
      typeof edit.phonetics?.selectedVariantIndex === "number" &&
      edit.phonetics.selectedVariantIndex !==
        current.phonetics?.selectedVariantIndex;

    const audio = current.audio?.filter((item) => {
      if (accentChanged || variantChanged) return false;
      if (item.role === "word" && nextWord !== current.originalForm)
        return false;
      if (item.role === "source" && nextSourceText !== current.evidence.text)
        return false;
      if (item.role === "example") {
        const idx = item.exampleIndex ?? 0;
        const oldEx = current.examples[idx]?.text;
        const newEx = nextExamples[idx]?.text;
        if (!newEx || oldEx !== newEx) return false;
      }
      return true;
    });

    const payload = cardSchema.parse({
      ...current,
      lemma: edit.lemma ?? current.lemma,
      originalForm: nextWord,
      partOfSpeech: edit.partOfSpeech ?? current.partOfSpeech,
      gloss: edit.gloss ?? current.gloss,
      translation: edit.translation,
      evidence: {
        ...current.evidence,
        text: nextSourceText,
        originalQuote,
        translation: edit.sourceTranslation,
      },
      examples: nextExamples,
      classification: {
        ...current.classification,
        ipa: nextIpaLabel,
      },
      phonetics: nextPhonetics,
      revision: current.revision + 1,
      audio,
    });

    cards[index] = studyCardSchema.parse({
      ...current,
      ...payload,
      difficulty: edit.difficulty ?? current.difficulty,
      tags: edit.tags ?? current.tags,
      audioStatus: computeAudioStatus(audio),
    });
    await client.query(
      "UPDATE vokai_deck SET cards=$3 WHERE owner_id=$1 AND id=$2",
      [owner, deck, JSON.stringify(cards)],
    );
    return cards[index];
  });
}

export async function updateCardImage(
  owner: string,
  deck: string,
  id: string,
  patch: {
    image?: ImageAsset;
    imageStatus: StudyCard["imageStatus"];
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

export async function replaceCardInDeck(
  owner: string,
  deck: string,
  id: string,
  expectedRevision: number,
  buildNext: (current: StudyCard) => StudyCard,
) {
  return inDeck(owner, deck, async (client, cards) => {
    const index = cards.findIndex((card) => card.id === id);
    const current = cards[index];
    if (!current) return undefined;
    if (current.revision !== expectedRevision) return "conflict" as const;
    const next = studyCardSchema.parse({
      ...buildNext(current),
      revision: current.revision + 1,
    });
    cards[index] = next;
    await client.query(
      "UPDATE vokai_deck SET cards=$3 WHERE owner_id=$1 AND id=$2",
      [owner, deck, JSON.stringify(cards)],
    );
    return next;
  });
}

export async function deleteCard(owner: string, deck: string, id: string) {
  return inDeck(owner, deck, async (client, cards) => {
    const filtered = cards.filter((card) => card.id !== id);
    if (filtered.length === cards.length) return false;
    await client.query(
      "DELETE FROM vokai_review_event WHERE owner_id=$1 AND deck_id=$2 AND card_id=$3",
      [owner, deck, id],
    );
    await client.query(
      "DELETE FROM vokai_review_state WHERE owner_id=$1 AND deck_id=$2 AND card_id=$3",
      [owner, deck, id],
    );
    await client.query(
      "UPDATE vokai_deck SET cards=$3 WHERE owner_id=$1 AND id=$2",
      [owner, deck, JSON.stringify(filtered)],
    );
    return true;
  });
}

export async function reorderCard(
  owner: string,
  deck: string,
  id: string,
  direction: "up" | "down",
) {
  return inDeck(owner, deck, async (client, cards) => {
    const index = cards.findIndex((card) => card.id === id);
    if (index < 0) return false;
    const target = direction === "up" ? index - 1 : index + 1;
    if (target < 0 || target >= cards.length) return true;
    const copy = [...cards];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    await client.query(
      "UPDATE vokai_deck SET cards=$3 WHERE owner_id=$1 AND id=$2",
      [owner, deck, JSON.stringify(copy)],
    );
    return true;
  });
}

export async function recordReview(
  owner: string,
  deck: string,
  card: string,
  event: string,
  rating: Rating,
) {
  return inDeck(owner, deck, async (client, cards) => {
    if (!cards.some((item) => item.id === card)) return;
    const replay = await client.query<{
      due_at: Date;
      interval_days: number;
      deck_id: string;
      card_id: string;
      rating: Rating;
    }>(
      "SELECT due_at, interval_days, deck_id, card_id, rating FROM vokai_review_event WHERE owner_id=$1 AND id=$2",
      [owner, event],
    );
    const existing = replay.rows[0];
    if (existing) {
      if (
        existing.deck_id !== deck ||
        existing.card_id !== card ||
        existing.rating !== rating
      )
        return;
      return { dueAt: existing.due_at, intervalDays: existing.interval_days };
    }
    const state = await client.query<{ interval_days: number }>(
      "SELECT interval_days FROM vokai_review_state WHERE owner_id=$1 AND deck_id=$2 AND card_id=$3",
      [owner, deck, card],
    );
    const next = nextReview(
      new Date(),
      rating,
      state.rows[0]?.interval_days ?? 0,
    );
    const inserted = await client.query(
      "INSERT INTO vokai_review_event(owner_id,id,deck_id,card_id,rating,due_at,interval_days) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING",
      [owner, event, deck, card, rating, next.dueAt, next.intervalDays],
    );
    if (!inserted.rowCount) return;
    await client.query(
      `INSERT INTO vokai_review_state(owner_id,deck_id,card_id,due_at,interval_days) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (owner_id,deck_id,card_id) DO UPDATE SET due_at=excluded.due_at, interval_days=excluded.interval_days`,
      [owner, deck, card, next.dueAt, next.intervalDays],
    );
    return { dueAt: next.dueAt, intervalDays: next.intervalDays };
  });
}
