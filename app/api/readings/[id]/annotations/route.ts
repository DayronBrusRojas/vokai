import {
  currentOwner,
  fail,
  sameSiteWrite,
} from "../../../../../src/http/session.ts";
import {
  annotationIdSchema,
  annotationSchema,
  chapterQuerySchema,
  getChapterAnnotations,
  removeAnnotation,
  saveAnnotation,
} from "../../../../../src/modules/annotations/server.ts";

type RouteContext = { params: Promise<{ id: string }> };
const uuid = (value: string) => annotationIdSchema.safeParse(value).success;

export async function GET(request: Request, context: RouteContext) {
  const owner = await currentOwner();
  if (!owner) return fail("Inicia sesión para continuar.", 401);
  const { id } = await context.params;
  if (!uuid(id)) return fail("Lectura no válida.");
  const chapterValue = new URL(request.url).searchParams.get("chapter");
  const chapter =
    chapterValue === null
      ? undefined
      : chapterQuerySchema.safeParse(chapterValue);
  if (!chapter?.success) return fail("Capítulo no válido.");
  const annotations = await getChapterAnnotations(owner, id, chapter.data);
  return annotations
    ? Response.json(annotations, {
        headers: { "Cache-Control": "private, no-store" },
      })
    : fail("No se encontró la lectura o el capítulo.", 404);
}

export async function POST(request: Request, context: RouteContext) {
  const owner = await currentOwner();
  if (!owner) return fail("Inicia sesión para continuar.", 401);
  if (!sameSiteWrite(request)) return fail("Solicitud no autorizada.", 403);
  const { id } = await context.params;
  if (!uuid(id)) return fail("Lectura no válida.");
  const size = Number(request.headers.get("content-length"));
  if (!size || size > 96000) return fail("Anotación demasiado grande.", 413);
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail("JSON no válido.");
  }
  const parsed = annotationSchema.safeParse(body);
  if (!parsed.success) return fail("Anotación no válida.");
  const annotation = await saveAnnotation(owner, id, parsed.data);
  return annotation
    ? Response.json(annotation)
    : fail("La selección no coincide con el texto de la lectura.", 422);
}

export async function DELETE(request: Request, context: RouteContext) {
  const owner = await currentOwner();
  if (!owner) return fail("Inicia sesión para continuar.", 401);
  if (!sameSiteWrite(request)) return fail("Solicitud no autorizada.", 403);
  const { id } = await context.params;
  if (!uuid(id)) return fail("Lectura no válida.");
  const parsed = annotationIdSchema.safeParse(
    new URL(request.url).searchParams.get("id"),
  );
  if (!parsed.success) return fail("Anotación no válida.");
  await removeAnnotation(owner, id, parsed.data);
  return Response.json({ ok: true });
}
