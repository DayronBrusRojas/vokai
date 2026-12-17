import { currentOwner } from "../../../../src/http/session";
import { readFile } from "node:fs/promises";
import {
  editorialCoverPath,
  localEditorialHost,
} from "../../../editorial-media";
import { worlds } from "../../../components/landing/world-covers";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ cover: string }> },
) {
  if (!(await currentOwner())) return new Response(null, { status: 401 });
  const { cover } = await params;
  const world = worlds.find(({ id }) => id === cover);

  if (
    !world ||
    !localEditorialHost(request.headers.get("host")) ||
    request.headers.get("sec-fetch-site") === "cross-site"
  ) {
    return new Response(null, { status: 404 });
  }

  const picture = await readFile(editorialCoverPath(world.id)).catch(
    () => null,
  );
  if (!picture) return new Response(null, { status: 404 });

  return new Response(new Uint8Array(picture), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "private, no-store",
      "Cross-Origin-Resource-Policy": "same-origin",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
