import { candidateKey } from "../../domain/document.ts";
import {
  createDeckSchema,
  hasPreparedReadingPlan,
  type DeckInput,
  type GenerationPlan,
  type StudyCard,
} from "../../domain/decks.ts";
import { normalizePassage } from "../../domain/stages.ts";
import { buildDictionaryPreparedEntry } from "../../domain/english-dictionary.ts";
import { database } from "../decks.ts";
import type { ReadingRow } from "./records.ts";
import { audioForVoice } from "./word-audio.ts";
import { matchesLookup, type LookupRow } from "./vocabulary.ts";

export async function prepareReadingDeck(
  owner: string,
  reading: string,
  requestId: string,
  target: string | null,
  voice: DeckInput["voice"],
  {
    termId,
    newDeck = false,
    authorize,
  }: {
    termId?: string;
    newDeck?: boolean;
    authorize?: () => Promise<unknown>;
  } = {},
) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    const {
      rows: [r],
    } = await client.query<ReadingRow>(
      "SELECT * FROM vokai_reading WHERE owner_id=$1 AND id=$2 FOR UPDATE",
      [owner, reading],
    );
    if (!r) {
      await client.query("ROLLBACK");
      return;
    }
    const {
      rows: [duplicate],
    } = await client.query(
      "SELECT id FROM vokai_deck WHERE owner_id=$1 AND id=$2 AND generation_plan->'reading'->>'id'=$3",
      [owner, requestId, reading],
    );
    if (duplicate) {
      await client.query("COMMIT");
      return { id: requestId };
    }
    const {
      rows: [primary],
    } = await client.query<{ id: string }>(
      "SELECT id FROM vokai_deck WHERE owner_id=$1 AND id=$2 AND target_deck_id IS NULL",
      [owner, r.deck_id],
    );
    target ??= newDeck ? null : (primary?.id ?? null);
    const {
      rows: [existing],
    } = await client.query<{ id: string; includes_term: boolean }>(
      `SELECT job.id, $4::uuid IS NULL OR EXISTS (
        SELECT 1 FROM vokai_reader_lookup lookup,
          jsonb_each(job.generation_plan->'reading'->'entries') entry
        WHERE lookup.owner_id=$1 AND lookup.reading_id=$2 AND lookup.id=$4
          AND entry.value->>'senseKey'=lookup.resolution->>'senseKey'
      ) AS includes_term
      FROM vokai_deck job
      WHERE job.owner_id=$1 AND job.generation_plan->'reading'->>'id'=$2::uuid::text
        AND job.stage NOT IN ('completed','cancelled','error')
        AND (job.target_deck_id IS NOT DISTINCT FROM $3::uuid OR job.id=$3)
      ORDER BY job.created_at LIMIT 1`,
      [owner, reading, target, termId ?? null],
    );
    if (existing) {
      await client.query("COMMIT");
      return { id: existing.id, destinationBusy: !existing.includes_term };
    }
    const {
      rows: [destination],
    } = await client.query<{ cards: StudyCard[]; input: DeckInput }>(
      "SELECT cards,input FROM vokai_deck WHERE owner_id=$1 AND id=$2 AND stage='completed' AND target_deck_id IS NULL",
      [owner, target],
    );
    if (target && !destination) {
      await client.query("ROLLBACK");
      return;
    }
    const { rows: selected } = await client.query<LookupRow>(
      `SELECT l.*,s.meaning,s.prepared_entry FROM vokai_reading_selection s JOIN vokai_reader_lookup l ON l.owner_id=s.owner_id AND l.id=s.lookup_id
      LEFT JOIN vokai_personal_vocabulary v ON v.owner_id=s.owner_id AND v.sense_key=s.sense_key
      WHERE s.owner_id=$1 AND s.reading_id=$2 AND v.status IS DISTINCT FROM 'known'
        AND ($3::uuid IS NULL OR s.sense_key=(SELECT resolution->>'senseKey' FROM vokai_reader_lookup WHERE owner_id=$1 AND reading_id=$2 AND id=$3)) ORDER BY s.created_at,s.sense_key`,
      [owner, reading, termId ?? null],
    );
    const entries = selected
      .filter(
        (entry) =>
          !destination?.cards.some((card) =>
            matchesLookup(card, entry, reading),
          ),
      )
      .slice(0, 100);
    if (!entries.length && selected.length && target) {
      await client.query("COMMIT");
      return { id: target, alreadyIncluded: true };
    }
    if (!entries.length) {
      await client.query("ROLLBACK");
      return;
    }
    const uniqueQuotes = [...new Set(entries.map((e) => e.quote))];
    const text = uniqueQuotes.join("\n\n");
    const sentences = normalizePassage(text).sentences;
    const plan: GenerationPlan = {
      text,
      sourceUrl: r.source_url,
      candidates: [],
      reading: {
        id: reading,
        author: r.author ?? undefined,
        credits: r.metadata.credits ?? [],
        entries: {},
      },
    };
    let quoteOffset = 0;
    const quoteStarts = new Map(
      uniqueQuotes.map((quote) => {
        const start = quoteOffset;
        quoteOffset += quote.length + 2;
        return [quote, start];
      }),
    );
    for (const entry of entries) {
      const start =
        (quoteStarts.get(entry.quote) ?? 0) +
        entry.start_offset -
        entry.quote_offset;
      const s = sentences.find(
        (sentence) =>
          sentence.start <= start &&
          sentence.start + sentence.text.length >= start + entry.form.length,
      );
      if (!s || !entry.resolution) continue;
      const candidate = {
        form: entry.form,
        lemma: entry.resolution.lemma,
        sentenceId: s.id,
        selectionId: entry.id,
      };
      plan.candidates.push(candidate);
      plan.reading!.entries[candidateKey(candidate)] = {
        senseKey: entry.resolution.senseKey,
        resolution: {
          ...entry.resolution,
          meaning: entry.meaning ?? entry.resolution.meaning,
        },
        chapter: entry.chapter,
        paragraph: entry.paragraph,
        offset: entry.start_offset,
        sentenceOffset: start - s.start,
        preparedEntry: entry.prepared_entry ?? undefined,
        preparedWordAudio: entry.audio_requested_at
          ? (audioForVoice(entry, destination?.input.voice ?? voice) ??
            undefined)
          : undefined,
        preparedWordVoice: destination?.input.voice ?? voice,
      };
    }
    if (plan.candidates.length !== entries.length) {
      await client.query("ROLLBACK");
      return;
    }
    const sourceText =
      text.length >= 20
        ? text
        : (r.chapters[entries[0].chapter]?.paragraphs[entries[0].paragraph] ??
          text);
    const parsed = createDeckSchema.safeParse({
      requestId,
      title: destination?.input.title ?? r.title.slice(0, 100),
      level: "B2",
      maxCards: entries.length,
      source: { kind: "text", text: sourceText },
      voice: destination?.input.voice ?? voice,
      speed: destination?.input.speed ?? 1,
    });
    if (!parsed.success) {
      await client.query("ROLLBACK");
      return;
    }
    const input = parsed.data;
    if (!hasPreparedReadingPlan(plan)) {
      let authorized = false;
      if (authorize) {
        try {
          await authorize();
          authorized = true;
        } catch {
          authorized = false;
        }
      }
      if (!authorized) {
        // Populate deterministic dictionary prepared entries so decks can be
        // compiled locally with Kokoro audio and licensed images without an LLM agent.
        for (const entry of entries) {
          if (!entry.resolution) continue;
          const matchingCandidate = plan.candidates.find(
            (c) => c.selectionId === entry.id,
          );
          if (!matchingCandidate) continue;
          const key = candidateKey(matchingCandidate);
          const planEntry = plan.reading?.entries[key];
          if (planEntry && !planEntry.preparedEntry) {
            planEntry.preparedEntry = buildDictionaryPreparedEntry({
              form: entry.form,
              quote: entry.quote,
              resolution: entry.resolution,
              meaning: entry.meaning,
            });
          }
        }
      }
    }
    if (!hasPreparedReadingPlan(plan)) await authorize?.();
    await client.query(
      "INSERT INTO vokai_deck(owner_id,id,input,target_deck_id,generation_plan) VALUES($1,$2,$3,$4,$5)",
      [owner, requestId, JSON.stringify(input), target, JSON.stringify(plan)],
    );
    await client.query(
      "INSERT INTO vokai_reader_deck_measurement(owner_id,deck_id,reading_id) VALUES($1,$2,$3)",
      [owner, requestId, reading],
    );
    await client.query(
      "INSERT INTO vokai_reading_deck_link(owner_id,reading_id,deck_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
      [owner, reading, target ?? requestId],
    );
    await client.query(
      "UPDATE vokai_reading SET deck_id=$3 WHERE owner_id=$1 AND id=$2 AND NOT EXISTS (SELECT 1 FROM vokai_deck WHERE owner_id=$1 AND id=vokai_reading.deck_id)",
      [owner, reading, target ?? requestId],
    );
    await client.query("COMMIT");
    return { id: requestId };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
