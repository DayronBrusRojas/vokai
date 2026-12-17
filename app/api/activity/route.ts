import { z } from "zod";
import { activityDate } from "../../../src/domain/activity";
import { currentOwner, fail, serviceFailure } from "../../../src/http/session";
import { studyActivity } from "../../../src/storage/activity";

export async function GET(request: Request) {
  const owner = await currentOwner();
  if (!owner) return fail("Inicia sesión.", 401);
  const params = new URL(request.url).searchParams;
  const zone = params.get("zone") ?? "UTC";
  const deck = params.get("deck");
  let currentYear: number;
  try {
    currentYear = Number(activityDate(new Date(), zone).slice(0, 4));
  } catch {
    return fail("Zona horaria inválida.");
  }
  const year = Number(params.get("year") ?? currentYear);
  if (
    !Number.isInteger(year) ||
    year < 1900 ||
    year > currentYear ||
    (deck !== null && !z.uuid().safeParse(deck).success)
  ) {
    return fail("Revisa el año y el mazo seleccionados.");
  }
  try {
    return Response.json(await studyActivity(owner, zone, year, deck));
  } catch (error) {
    return serviceFailure(error);
  }
}
