import { env } from "cloudflare:workers";
import { sha256 } from "./secrets";

/** Why a request isn't one of the owner's scripts asking for something of the household's data, which
 *  is a POST that carries the `RESTORE_TOKEN` secret, or null when it is one. */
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

async function sameSecret(carried: string, expected: string): Promise<boolean> {
  const [a, b] = await Promise.all([sha256(carried), sha256(expected)]);
  return crypto.subtle.timingSafeEqual(a, b);
}
