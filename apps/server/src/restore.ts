import { env } from "cloudflare:workers";
import { theHousehold } from "./household";
import { sha256 } from "./secrets";

/** Where the owner's restore script asks the household to roll back or load a copy. */
export const restorePath = "/restore";

const restartTries = 5;

/** Restores the household, for the owner's restore script, with the `RESTORE_TOKEN` secret as a
 *  bearer token. A JSON body with `at`, a time, rolls it back to that moment, then gives it a new
 *  generation. One with `copy`, a copy's name, takes the next step of loading that copy. */
export async function handleRestore(request: Request): Promise<Response> {
  if (request.method !== "POST") {
    return new Response("Restore with a POST.", { status: 405, headers: { Allow: "POST" } });
  }
  const token = (env as { RESTORE_TOKEN?: string }).RESTORE_TOKEN?.trim() ?? "";
  if (token === "") {
    return new Response("Restoring is off: the Worker has no RESTORE_TOKEN secret.", {
      status: 403,
    });
  }
  const carried = request.headers.get("Authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1] ?? "";
  if (!(await sameSecret(carried, token))) {
    return new Response("That isn't the restore token.", { status: 401 });
  }

  let body: { at?: unknown; copy?: unknown };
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
  return new Response("Say which moment to roll back to, as at, or which copy to load, as copy.", {
    status: 400,
  });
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
