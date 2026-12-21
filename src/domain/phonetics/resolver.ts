import { findTargetOffsets } from "../study-evidence.ts";
import {
  arpabetToPhonetics,
  ipaToSpanishApprox,
  lookupCmuVariants,
} from "./arpabet.ts";
import {
  HETERONYM_RULES,
  type Accent,
  type HeteronymRule,
  type PhoneticVariant,
  type PhoneticsInfo,
} from "./tables.ts";

/**
 * Masks every occurrence of `target` other than the active `[targetOffset, targetEnd]`
 * span so neighboring identical heteronyms (e.g. "record the record") cannot
 * trigger each other's contextual regex rules.
 */
function scopedEvidenceWindow(
  evidence: string,
  target: string,
  targetOffset?: number,
  targetEnd?: number,
) {
  if (!evidence || targetOffset === undefined) return evidence;
  const end = targetEnd ?? targetOffset + target.length;
  if (targetOffset < 0 || end <= targetOffset || end > evidence.length) {
    return evidence;
  }
  const matches = findTargetOffsets(evidence, target, false);
  const active = matches.find(
    (span) => span.start === targetOffset && span.end === end,
  );
  if (!active || matches.length <= 1) return evidence;

  let out = "";
  let cursor = 0;
  for (const span of matches) {
    if (span.start === active.start && span.end === active.end) continue;
    out += evidence.slice(cursor, span.start) + "___";
    cursor = span.end;
  }
  out += evidence.slice(cursor);
  return out;
}

function selectVariantByContext(params: {
  rules: HeteronymRule[] | undefined;
  usVariants: PhoneticVariant[];
  target: string;
  partOfSpeech?: string;
  gloss?: string;
  evidenceText?: string;
  targetOffset?: number;
  targetEnd?: number;
  preferredVariantIndex?: number;
}) {
  const { rules, usVariants, target } = params;
  if (rules && usVariants.length > 1) {
    const pos = params.partOfSpeech ?? "";
    const gloss = params.gloss ?? "";
    const evidence = scopedEvidenceWindow(
      params.evidenceText ?? "",
      target,
      params.targetOffset,
      params.targetEnd,
    );
    const scores = usVariants.map((variant, idx) => {
      const rule = rules.find((r) => r.entryKey === variant.entryKey);
      let score = 0;
      if (rule) {
        if (rule.contextMatch.test(evidence)) score += 4;
        if (rule.posMatch.test(pos)) score += 3;
        if (rule.glossMatch.test(gloss)) score += 2;
      }
      if (
        typeof params.preferredVariantIndex === "number" &&
        idx === params.preferredVariantIndex
      ) {
        score += 0.5;
      }
      return score;
    });
    const maxScore = Math.max(...scores);
    const winners = scores.flatMap((score, idx) =>
      score === maxScore ? [idx] : [],
    );
    const selectedIndex = winners[0] ?? 0;
    if (maxScore > 0 && winners.length === 1) {
      return {
        selectedIndex,
        matchedByContext: maxScore >= 2,
        ambiguous: false,
      };
    }
    return { selectedIndex, matchedByContext: false, ambiguous: true };
  }

  if (
    typeof params.preferredVariantIndex === "number" &&
    params.preferredVariantIndex >= 0 &&
    params.preferredVariantIndex < usVariants.length
  ) {
    return {
      selectedIndex: params.preferredVariantIndex,
      matchedByContext: true,
      ambiguous: false,
    };
  }
  return {
    selectedIndex: 0,
    matchedByContext: false,
    ambiguous: usVariants.length > 1,
  };
}

function resolveUkPhonetics(params: {
  rules: HeteronymRule[] | undefined;
  usVariants: PhoneticVariant[];
  selectedIndex: number;
  matchedByContext: boolean;
  ambiguous: boolean;
  ukEstimateIpa?: string;
}): PhoneticsInfo {
  const {
    rules,
    usVariants,
    selectedIndex,
    matchedByContext,
    ambiguous,
    ukEstimateIpa,
  } = params;
  const matchedRule = rules?.find(
    (r) => r.entryKey === usVariants[selectedIndex]?.entryKey,
  );
  const ukIpa = matchedRule?.ukIpa ?? ukEstimateIpa;
  const ukVariants: PhoneticVariant[] =
    rules?.map((r) => ({
      entryKey: r.entryKey,
      ipa: r.ukIpa ?? "",
      kokoroIpa: r.ukKokoroIpa ?? "",
      spanishApprox: ipaToSpanishApprox(r.ukIpa ?? ""),
      syllables: (r.ukIpa ?? "").replace(/^\/|\/$/g, "").split("."),
      stressedSyllable: 0,
      accent: "en-GB" as const,
      origin: "estimate" as const,
      posHint: r.posHint,
      senseHint: r.senseHint,
    })) ?? [];

  if (ukIpa) {
    const cleanUk = ukIpa.startsWith("/") ? ukIpa : `/${ukIpa}/`;
    return {
      ipa: cleanUk,
      kokoroIpa: matchedRule?.ukKokoroIpa,
      spanishApprox: ipaToSpanishApprox(cleanUk),
      syllables: cleanUk.replace(/^\/|\/$/g, "").split("."),
      stressedSyllable: 0,
      accent: "en-GB",
      origin: "estimate",
      verification: "estimated",
      provenance: {
        source: matchedRule
          ? "Regla contextual en-GB"
          : "eSpeak / phonemizer (en-GB)",
        version: "vokai-phonetics-v1",
        note: "CMUdict cubre pronunciación norteamericana (en-US); la forma británica es estimada.",
      },
      variants: ukVariants.length > 1 ? ukVariants : usVariants,
      selectedVariantIndex: ukVariants.length > 1 ? selectedIndex : undefined,
      matchedByContext,
      ...(ambiguous ? { ambiguous: true } : {}),
    };
  }
  return {
    ipa: "No disponible",
    accent: "en-GB",
    origin: "unavailable",
    verification: "unavailable",
    provenance: {
      source: "Sin fuente en-GB verificada",
      version: "vokai-phonetics-v1",
      note: "CMUdict solo verifica en-US; no se mostró pronunciación británica sin estimación.",
    },
    variants: usVariants.length > 0 ? usVariants : undefined,
    matchedByContext: false,
  };
}

export function resolveWordPhonetics(params: {
  word: string;
  lemma?: string;
  partOfSpeech?: string;
  gloss?: string;
  evidenceText?: string;
  targetOffset?: number;
  targetEnd?: number;
  accent?: Accent;
  preferredVariantIndex?: number;
  ukEstimateIpa?: string;
}): PhoneticsInfo {
  const accent = params.accent ?? "en-US";
  const target = params.word.trim();
  const baseKey = target.toLowerCase().replace(/^[^a-z']+|[^a-z']+$/g, "");
  const lemmaKey = (params.lemma ?? baseKey)
    .toLowerCase()
    .replace(/^[^a-z']+|[^a-z']+$/g, "");

  const heteronymKey = Object.hasOwn(HETERONYM_RULES, baseKey)
    ? baseKey
    : Object.hasOwn(HETERONYM_RULES, lemmaKey)
      ? lemmaKey
      : undefined;
  const rules = heteronymKey ? HETERONYM_RULES[heteronymKey] : undefined;

  const words = target.split(/\s+/).filter(Boolean);
  if (words.length > 1) {
    const cmuEntries = words.map((part) => lookupCmuVariants(part));
    if (accent === "en-US" && cmuEntries.every((list) => list.length > 0)) {
      const firstVariants = cmuEntries.map((list) =>
        arpabetToPhonetics(list[0].arpabet, list[0].entryKey),
      );
      return {
        ipa: "/" + firstVariants.map((v) => v.ipa.slice(1, -1)).join(" ") + "/",
        kokoroIpa: firstVariants.map((v) => v.kokoroIpa).join(" "),
        spanishApprox: firstVariants.map((v) => v.spanishApprox).join(" "),
        accent,
        origin: "source",
        verification: "verified",
        provenance: {
          source: "CMU Pronouncing Dictionary",
          version: "3.0.0",
          reference: "https://github.com/cmusphinx/cmudict",
          note: "Palabras combinadas desde CMUdict (en-US).",
        },
      };
    }
    if (params.ukEstimateIpa) {
      return {
        ipa: params.ukEstimateIpa,
        spanishApprox: ipaToSpanishApprox(params.ukEstimateIpa),
        accent,
        origin: "estimate",
        verification: "estimated",
        provenance: {
          source:
            accent === "en-GB"
              ? "eSpeak / phonemizer (en-GB)"
              : "eSpeak / phonemizer",
          version: "kokoro-phonemizer",
          note: "Expresión compuesta o fuera de CMUdict; transcripción estimada.",
        },
      };
    }
    return {
      ipa: "No disponible",
      accent,
      origin: "unavailable",
      verification: "unavailable",
    };
  }

  const rawVariants = lookupCmuVariants(target);
  const usVariants: PhoneticVariant[] = rawVariants.map(
    ({ entryKey, arpabet }) => {
      const rule = rules?.find((r) => r.entryKey === entryKey);
      return arpabetToPhonetics(arpabet, entryKey, rule);
    },
  );

  const { selectedIndex, matchedByContext, ambiguous } = selectVariantByContext(
    {
      rules,
      usVariants,
      target,
      partOfSpeech: params.partOfSpeech,
      gloss: params.gloss,
      evidenceText: params.evidenceText,
      targetOffset: params.targetOffset,
      targetEnd: params.targetEnd,
      preferredVariantIndex: params.preferredVariantIndex,
    },
  );

  if (accent === "en-GB") {
    return resolveUkPhonetics({
      rules,
      usVariants,
      selectedIndex,
      matchedByContext,
      ambiguous,
      ukEstimateIpa: params.ukEstimateIpa,
    });
  }

  if (usVariants.length > 0) {
    const chosen = usVariants[selectedIndex] ?? usVariants[0];
    return {
      ipa: chosen.ipa,
      kokoroIpa: chosen.kokoroIpa,
      spanishApprox: chosen.spanishApprox,
      syllables: chosen.syllables,
      stressedSyllable: chosen.stressedSyllable,
      accent: "en-US",
      origin: "source",
      verification: "verified",
      provenance: {
        source: "CMU Pronouncing Dictionary",
        version: "3.0.0",
        reference: "https://github.com/cmusphinx/cmudict",
        entryKey: chosen.entryKey,
        note:
          usVariants.length > 1
            ? matchedByContext
              ? `Variante ${selectedIndex + 1} de ${usVariants.length} seleccionada por contexto.`
              : ambiguous
                ? `Evidencia insuficiente o ambigua (${usVariants.length} variantes posibles); verifica la pronunciación contextual.`
                : `Múltiples variantes (${usVariants.length}); requiere selección contextual.`
            : undefined,
      },
      variants: usVariants,
      selectedVariantIndex: selectedIndex,
      matchedByContext,
      ...(ambiguous ? { ambiguous: true } : {}),
    };
  }

  if (params.ukEstimateIpa) {
    const clean = params.ukEstimateIpa.startsWith("/")
      ? params.ukEstimateIpa
      : `/${params.ukEstimateIpa}/`;
    return {
      ipa: clean,
      spanishApprox: ipaToSpanishApprox(clean),
      accent,
      origin: "estimate",
      verification: "estimated",
      provenance: {
        source: "eSpeak / phonemizer",
        version: "kokoro-phonemizer",
        note: "Palabra fuera de CMUdict; transcripción estimada.",
      },
    };
  }

  return {
    ipa: "No disponible",
    accent,
    origin: "unavailable",
    verification: "unavailable",
  };
}
