import { env } from "cloudflare:workers";
import { theHousehold } from "./household";
import { sha256 } from "./secrets";

/** Where the owner's restore script asks the household to roll back or load a copy. */
export const restorePath = "/restore";

const restartTries = 5;

/** Answers the owner's restore script, which carries the `RESTORE_TOKEN` secret: rolls the household
 *  back to the time in `at`, takes the next step of loading the copy named in `copy`, or lists the
 *  finished copies, newest first, for `list`. */
export async function handleRestore(request: Request): Promise<Response> {
  const refused = await refuseUnlessOwner(request);
  if (refused) return refused;

  let body: { at?: unknown; copy?: unknown; list?: unknown };
  try {
    body = await request.json();
  } catch {
    return new Response("Send JSON.", { status: 400 });
  }
  if (typeof body.at === "string") return rollBack(Date.parse(body.at));
  if (typeof body.copy === "string") {
    const step = await theHousehold().loadCopy(body.copy);
    if ("problem" in step) return new Response(step.problem, { status: 400 });
    return Response.json(step);
  }
  if (body.list === true) return Response.json({ copies: await theHousehold().copies() });
  return new Response("Say which moment to roll back to, as at, or which copy to load, as copy.", {
    status: 400,
  });
}

/** Why a request isn't one of the owner's scripts asking for something that replaces the household's
 *  data, which is a POST that carries the `RESTORE_TOKEN` secret, or null when it is one. */
export async function refuseUnlessOwner(request: Request): Promise<Response | null> {
  if (request.method !== "POST") {
    return new Response("Ask with a POST.", { status: 405, headers: { Allow: "POST" } });
  }
  const token = (env as { RESTORE_TOKEN?: string }).RESTORE_TOKEN?.trim() ?? "";
  if (token === "") {
    return new Response("This is off: the Worker has no RESTORE_TOKEN secret.", { status: 403 });
  }
  const carried = request.headers.get("Authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1] ?? "";
  if (await sameSecret(carried, token)) return null;
  return new Response("That isn't the restore token.", { status: 401 });
}

async function rollBack(at: number): Promise<Response> {
  if (Number.isNaN(at)) return new Response("That isn't a time.", { status: 400 });
  const refused = await theHousehold().rollBackTo(at);
  if (refused) return new Response(refused.problem, { status: 400 });
  await theHousehold()
    .restart()
    .catch(() => undefined);
  for (let tries = 1; ; tries++) {
    try {
      const generation = await theHousehold().startNewGeneration();
      return Response.json({ done: true, generation });
    } catch (error) {
      if (tries === restartTries) throw error;
      await new Promise((resolve) => setTimeout(resolve, 200 * tries));
    }
  }
}

async function sameSecret(carried: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([sha256(carried), sha256(expected)]);
  return crypto.subtle.timingSafeEqual(a, b);
}
