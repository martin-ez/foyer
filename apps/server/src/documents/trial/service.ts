import { answerPage } from "../../conversion/plain-page";
import { sessionIn } from "../../signed-in";
import { documentsOf } from "../sync";
import { trialPage } from "./page";

const path = "/search-trial.html";
const asks = "/search-trial/ask";
const imagePattern = /^\/search-trial\/images\/([0-9a-f-]{36})\.jpg$/;

/** Answers the page of the throwaway trial of search by meaning, or gives null for anything else. */
export async function handleTrial(request: Request): Promise<Response | null> {
  const { pathname, origin } = new URL(request.url);
  const imageId = imagePattern.exec(pathname)?.[1];
  if (pathname !== path && pathname !== asks && imageId === undefined) return null;
  const session = await sessionIn(request);
  if (!session) {
    return new Response("Sign in to Foyer first, then open this again.", { status: 401 });
  }
  const { id } = session.member;
  if (pathname === path) {
    const answer = answerPage(trialPage);
    answer.headers.set(
      "Content-Security-Policy",
      "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src 'self' blob: data:",
    );
    if (session.cookie) answer.headers.append("Set-Cookie", session.cookie);
    return answer;
  }
  const store = documentsOf(request);
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  if (imageId !== undefined) {
    const bytes = await store.trialImage(id, imageId);
    if (!bytes) return new Response(null, { status: 404, headers });
    return new Response(bytes, { headers: { ...headers, "Content-Type": "image/jpeg" } });
  }
  if (request.method !== "POST" || request.headers.get("Origin") !== origin) {
    return new Response(null, { status: 403 });
  }
  const { answer, problem } = await store.trial(id, await request.arrayBuffer());
  return new Response(answer ?? JSON.stringify({ problem }), {
    status: problem === undefined ? 200 : 500,
    headers: { ...headers, "Content-Type": "application/json" },
  });
}
