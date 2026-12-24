import { householdOf } from "./households";
import { refuseUnlessOwner } from "./owner";

/** Where the owner's restore script asks the household to roll back or load a copy. */
export const restorePath = "/restore";

const restartTries = 5;

/** Answers the owner's restore script, which carries the `RESTORE_TOKEN` secret: rolls the household
 *  back to the time in `at`, takes the next step of loading its copy named in `copy`, or for `list`,
 *  lists its finished copies, newest first. */
export async function handleRestore(request: Request): Promise<Response> {
  const refused = await refuseUnlessOwner(request);
  if (refused) return refused;

  let body: { at?: unknown; copy?: unknown; list?: unknown };
  try {
    body = await request.json();
  } catch {
    return new Response("Send JSON.", { status: 400 });
  }
  if (typeof body.at === "string") return rollBack(Date.parse(body.at), request);
  const household = householdOf(request);
  if (typeof body.copy === "string") {
    const step = await household.loadCopy(body.copy);
    if ("problem" in step) return new Response(step.problem, { status: 400 });
    return Response.json(step);
  }
  if (body.list === true) return Response.json({ copies: await household.copies() });
  return new Response("Say which moment to roll back to, as at, or which copy to load, as copy.", {
    status: 400,
  });
}

async function rollBack(at: number, request: Request): Promise<Response> {
  if (Number.isNaN(at)) return new Response("That isn't a time.", { status: 400 });
  const household = householdOf(request);
  const refused = await household.rollBackTo(at);
  if (refused) return new Response(refused.problem, { status: 400 });
  await household.restart().catch(() => undefined);
  for (let tries = 1; ; tries++) {
    try {
      const generation = await householdOf(request).startNewGeneration();
      return Response.json({ done: true, generation });
    } catch (error) {
      if (tries === restartTries) throw error;
      await new Promise((resolve) => setTimeout(resolve, 200 * tries));
    }
  }
}
