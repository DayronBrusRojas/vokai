import { cookies } from "next/headers";
import {
  sessionName,
  sessionOwner,
  trustedWrite,
} from "../modules/access/server";

export async function currentOwner() {
  return sessionOwner((await cookies()).get(sessionName)?.value);
}

export const sameSiteWrite = trustedWrite;

export function fail(error: string, status = 400, errorKind?: string) {
  return Response.json(errorKind ? { error, errorKind } : { error }, {
    status,
  });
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
