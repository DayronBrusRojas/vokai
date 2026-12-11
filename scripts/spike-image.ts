import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolveVisual } from "../src/domain/visuals.ts";
import { requestSchema, validateDeckResult } from "../src/domain/contracts.ts";
import { commonsSearch } from "../src/providers/commons.ts";

const fixture = JSON.parse(await readFile("fixtures/spike-a.json", "utf8"));
const request = requestSchema.parse(fixture.request);
if (request.source.kind !== "text") throw new Error("Fixture must be text");
const { cards } = validateDeckResult(
  request,
  request.source.text,
  fixture.result,
);
const direction = cards[0].visual;
if (!direction) throw new Error("Missing direction in fixture");
const signal = AbortSignal.timeout(25_000);
const start = performance.now();
const result = await resolveVisual(direction, {
  search: commonsSearch,
  signal,
  // This exact work was reviewed for sense relevance and CC0 at the source.
  approve: async (asset) =>
    asset.license === "CC0" &&
    asset.title === "File:An Infantryman Drawing his Sword MET DP803127.jpg",
});
if (result.status !== "attached" || !result.asset.imageUrl) {
  throw new Error(JSON.stringify(result));
}
const reply = await fetch(result.asset.imageUrl, { signal });
if (!reply.ok || !reply.headers.get("content-type")?.startsWith("image/")) {
  throw new Error("Thumbnail unavailable");
}
const bytes = Buffer.from(await reply.arrayBuffer());
await mkdir("data/local", { recursive: true });
await writeFile("data/local/spike-image.jpg", bytes);
console.log(
  JSON.stringify({
    elapsedMs: Math.round(performance.now() - start),
    bytes: bytes.length,
    ...result,
  }),
);
