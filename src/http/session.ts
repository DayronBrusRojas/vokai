import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";

export async function currentOwner(create = false) {
  const personal = z
    .uuid()
    .safeParse(process.env.VOKAI_PERSONAL_WORKSPACE_ID?.trim());
  if (personal.success) return personal.data;
  const jar = await cookies();
  const current = z.uuid().safeParse(jar.get("vokai_workspace")?.value);
  if (current.success) return current.data;
  if (!create) return;
  const owner = randomUUID();
  jar.set("vokai_workspace", owner, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.VOKAI_SECURE_COOKIE === "1",
    path: "/",
    maxAge: 60 * 60 * 24 * 90,
  });
  return owner;
}

export function sameSiteWrite(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  return site === null || site === "same-origin" || site === "none";
}

export function fail(error: string, status = 400) {
  return Response.json({ error }, { status });
}

export function serviceFailure(error: unknown) {
  const code = (error as { code?: string } | null)?.code;
  if (code === "23505")
    return fail(
      "Ya hay un mazo en generación. Puedes seguir su progreso en la biblioteca.",
      409,
    );
  console.error("[biblioteca] Fallo de almacenamiento", {
    code:
      typeof code === "string" && /^[A-Z0-9_]{3,24}$/.test(code)
        ? code
        : "UNKNOWN",
  });
  return fail(
    "La biblioteca no está disponible en este momento. Vuelve a intentarlo en unos segundos.",
    503,
  );
}
