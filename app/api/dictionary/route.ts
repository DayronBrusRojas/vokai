import { currentOwner } from "../../../src/http/session";
import { resolveWordInContext } from "../../../src/domain/english-dictionary";
import { fail, serviceFailure } from "../../../src/http/session";
import {
  createPostgresDictionaryStore,
  searchDictionaryEntries,
} from "../../../src/storage/dictionary";

const store = createPostgresDictionaryStore();

export async function GET(request: Request) {
  if (!(await currentOwner())) return new Response(null, { status: 401 });
  const url = new URL(request.url);
  const query = (url.searchParams.get("q") ?? "").trim();
  const sentence = (url.searchParams.get("sentence") ?? "").trim();
  const mode = url.searchParams.get("mode") ?? "lookup";

  if (!query || query.length > 90) {
    return fail("Introduce una palabra o expresión en inglés.");
  }

  try {
    if (mode === "search") {
      const entries = await searchDictionaryEntries(query, 15);
      return Response.json(
        { query, entries },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }

    const contextSentence = sentence || query;
    const idx = contextSentence.toLowerCase().indexOf(query.toLowerCase());
    const targetStart = idx >= 0 ? idx : 0;
    const targetEnd = targetStart + query.length;
    const resolved = await resolveWordInContext(
      {
        form: query,
        sentence: contextSentence,
        targetStart,
        targetEnd,
      },
      store,
    );

    if (!resolved) {
      return Response.json(
        {
          query,
          found: false,
          suggestions: await searchDictionaryEntries(query.slice(0, 4), 6),
        },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }

    return Response.json(
      {
        query,
        found: true,
        ...resolved,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return serviceFailure(error);
  }
}
