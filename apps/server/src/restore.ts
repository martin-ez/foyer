import { env } from "cloudflare:workers";
import type { Documents } from "./documents/documents";
import { documentsOf } from "./documents/sync";
import type { Household } from "./household";
import { householdOf } from "./households";
import { sha256 } from "./secrets";

/** Where the owner's restore script asks the household to roll back or load a copy. */
export const restorePath = "/restore";

const restartTries = 5;

/** Answers the owner's restore script, which carries the `RESTORE_TOKEN` secret: rolls the store the
 *  household uses back to the time in `at`, takes the next step of loading its copy named in `copy`,
 *  or for `list`, lists its finished copies, newest first, and whether the household has switched. */
export async function handleRestore(request: Request): Promise<Response> {
  const refused = await refuseUnlessOwner(request);
  if (refused) return refused;

  let body: { at?: unknown; copy?: unknown; list?: unknown };
  try {
    body = await request.json();
  } catch {
    return new Response("Send JSON.", { status: 400 });
  }
  const todays = () => householdOf(request.headers, new URL(request.url));
  const { frozen } = await todays().standing();
  const hasSwitched = frozen !== null && frozen.switchedAt !== null;
  const store = hasSwitched ? documentsOf(request) : todays();
  if (typeof body.at === "string") {
    return rollBack(Date.parse(body.at), store, () =>
      hasSwitched ? documentsOf(request).startNewGeneration() : todays().startNewGeneration(frozen),
    );
  }
  if (typeof body.copy === "string") {
    const step = await store.loadCopy(body.copy);
    if ("problem" in step) return new Response(step.problem, { status: 400 });
    return Response.json(step);
  }
  if (body.list === true) return Response.json({ copies: await store.copies(), hasSwitched });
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

async function rollBack(
  at: number,
  store: DurableObjectStub<Household> | DurableObjectStub<Documents>,
  startNewGeneration: () => Promise<string>,
): Promise<Response> {
  if (Number.isNaN(at)) return new Response("That isn't a time.", { status: 400 });
  const refused = await store.rollBackTo(at);
  if (refused) return new Response(refused.problem, { status: 400 });
  await store.restart().catch(() => undefined);
  for (let tries = 1; ; tries++) {
    try {
      const generation = await startNewGeneration();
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
