import { z } from "zod";
import { currentOwner, fail, serviceFailure } from "../../../src/http/session";
import {
  getAgentHistory,
  getDeckUsage,
} from "../../../src/storage/agent-usage";

const query = z.object({
  days: z.enum(["1", "7", "30"]).default("7"),
  offset: z.coerce.number().int().min(-840).max(840).default(0),
  deck: z.uuid().optional(),
  scope: z.literal("deck").optional(),
});

export async function GET(request: Request) {
  const parsed = query.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!parsed.success) return fail("Revisa los filtros de consumo.");
  const { deck, days, offset, scope } = parsed.data;
  if (scope && !deck) return fail("Selecciona un mazo.");
  try {
    const owner = await currentOwner();
    return Response.json(
      owner
        ? scope && deck
          ? await getDeckUsage(owner, deck)
          : await getAgentHistory(owner, Number(days), offset, deck)
        : [],
    );
  } catch (error) {
    return serviceFailure(error);
  }
}
