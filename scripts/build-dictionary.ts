import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { gzipSync } from "node:zlib";

type CompactPos = "n" | "v" | "a" | "r" | "x" | "o";
type CompactSense = {
  p: CompactPos;
  m: string[];
  g: string;
};

const POS_MAP: Record<string, CompactPos> = {
  n: "n",
  pn: "n",
  noun: "n",
  v: "v",
  verb: "v",
  adj: "a",
  adjective: "a",
  adv: "r",
  adverb: "r",
  phrase: "x",
  idiom: "x",
  proverb: "x",
  prep: "o",
  preposition: "o",
  conj: "o",
  conjunction: "o",
  pron: "o",
  pronoun: "o",
  interj: "o",
  interjection: "o",
  num: "o",
  art: "o",
  det: "o",
  determiner: "o",
};

function decodeXml(input: string) {
  return input
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/\s+/gu, " ")
    .trim();
}

function cleanMeaning(value: string) {
  return decodeXml(value)
    .replace(/\s*\([^)]{35,}\)/g, "")
    .trim();
}

const inputPath = process.argv[2];
const outputPath = process.argv[3] || "data/dictionary/eng-spa.json.gz";

if (!inputPath) {
  console.error(
    "Usage: node scripts/build-dictionary.ts <path-to-eng-spa.tei> [output.json.gz]",
  );
  process.exit(1);
}

const tei = await readFile(inputPath, "utf8");
const dictionary = new Map<string, CompactSense[]>();

const chunks = tei.split("<entry>");
chunks.shift();

let totalSenses = 0;

for (const chunk of chunks) {
  const orthMatch = /<orth>([^<]+)<\/orth>/.exec(chunk);
  if (!orthMatch) continue;
  const orth = decodeXml(orthMatch[1]);
  if (!orth || orth.length > 64 || !/^[a-zA-Z]/.test(orth)) continue;
  // Skip entries with odd punctuation that aren't normal words/phrases
  if (!/^[a-zA-Z][a-zA-Z\s'’-]*$/.test(orth)) continue;

  const key = orth.toLowerCase().replaceAll("’", "'").trim();
  const posMatch = /<pos>([^<]+)<\/pos>/.exec(chunk);
  const rawPos = posMatch ? posMatch[1].trim().toLowerCase() : "";
  const pos: CompactPos = POS_MAP[rawPos] ?? (key.includes(" ") ? "x" : "o");

  const topSenses = chunk.split(/<sense>\s*<cit\b/);
  topSenses.shift();

  const parsed: CompactSense[] = [];
  for (const senseChunk of topSenses) {
    const quotes = [...senseChunk.matchAll(/<quote>([^<]+)<\/quote>/g)]
      .map((match) => cleanMeaning(match[1]))
      .filter((value) => value.length > 0 && value.length <= 80);
    if (!quotes.length) continue;

    const defs = [...senseChunk.matchAll(/<def>([^<]+)<\/def>/g)]
      .map((match) => decodeXml(match[1]))
      .filter((value) => value.length > 0 && value.length <= 160);

    // Prefer concise, natural Spanish equivalents first
    const uniqueMeanings = [...new Set(quotes)].slice(0, 4);
    const gloss = defs.slice(0, 2).join("; ").slice(0, 140);
    parsed.push({ p: pos, m: uniqueMeanings, g: gloss });
  }

  if (!parsed.length) continue;
  const list = dictionary.get(key) ?? [];
  for (const sense of parsed) {
    const duplicate = list.some(
      (existing) =>
        existing.p === sense.p &&
        existing.m[0]?.toLowerCase() === sense.m[0]?.toLowerCase() &&
        existing.g.toLowerCase() === sense.g.toLowerCase(),
    );
    if (!duplicate && list.length < 14) {
      list.push(sense);
      totalSenses++;
    }
  }
  dictionary.set(key, list);
}

// Keep deterministic sorted keys for reproducible builds and better gzip compression
const sortedEntries = [...dictionary.entries()].sort(([a], [b]) =>
  a < b ? -1 : a > b ? 1 : 0,
);
const json = JSON.stringify(Object.fromEntries(sortedEntries));
const gz = gzipSync(Buffer.from(json, "utf8"), { level: 9 });

await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, gz);

console.log(
  JSON.stringify({
    headwords: sortedEntries.length,
    senses: totalSenses,
    rawMB: Number((json.length / 1_000_000).toFixed(2)),
    gzipMB: Number((gz.length / 1_000_000).toFixed(2)),
    outputPath,
  }),
);
