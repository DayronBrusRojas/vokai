import {
  currentOwner,
  fail,
  sameSiteWrite,
  serviceFailure,
} from "../../../src/http/session";
import {
  changePreferences,
  preferenceSnapshot,
} from "../../../src/modules/preferences/server";

export async function GET() {
  const owner = await currentOwner();
  if (!owner) return fail("Inicia sesión.", 401);
  try {
    return Response.json(await preferenceSnapshot(owner), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return serviceFailure(error);
  }
}

export async function PATCH(request: Request) {
  if (!sameSiteWrite(request)) return fail("Solicitud externa rechazada.", 403);
  const owner = await currentOwner();
  if (!owner) return fail("Inicia sesión.", 401);
  try {
    const result = await changePreferences(
      owner,
      await request.json().catch(() => null),
    );
    if (result.status === 400)
      return fail("Revisa las preferencias o vuelve a iniciar sesión.", 400);
    if (result.status === 409)
      return fail(
        "El ajuste cambió o el documento ya no está disponible.",
        409,
      );
    return Response.json(result.row, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return serviceFailure(error);
  }
}
