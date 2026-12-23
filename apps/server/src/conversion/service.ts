import { documentsOf } from "../documents/sync";
import { refuseUnlessOwner } from "../restore";
import { sessionIn } from "../signed-in";
import { reportPage } from "./report-page";

/** Where the owner's script asks for a conversion, one step at a time. */
export const convertPath = "/convert";

/** Where a member reads what the last conversion did. It ends as a file does, because the web app's
 *  service worker answers any other page's address with the app. */
export const reportPath = "/conversion.html";

const drawingPattern = /^\/conversion\/drawings\/([0-9a-f-]{36})\.svg$/;

/** Answers the owner's conversion script, which carries the `RESTORE_TOKEN` secret, a member who
 *  opens the last conversion's report, or one of its drawings, or gives null for anything else. */
export async function handleConversion(request: Request): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  if (pathname === convertPath) return convert(request);
  const drawingId = drawingPattern.exec(pathname)?.[1];
  if (pathname !== reportPath && drawingId === undefined) return null;
  if (request.method !== "GET") {
    return new Response(null, { status: 405, headers: { Allow: "GET" } });
  }
  const session = await sessionIn(request);
  if (!session)
    return new Response("Sign in to Foyer first, then open this again.", { status: 401 });
  const { id } = session.member;
  const store = documentsOf(request);
  if (await store.isConverting()) {
    return new Response("Foyer is being converted right now. Open this again once it's done.", {
      status: 503,
    });
  }
  const answer =
    drawingId === undefined
      ? page(reportPage(await store.conversionReport(id)))
      : picture(await store.drawingPicture(id, drawingId));
  if (session.cookie) answer.headers.append("Set-Cookie", session.cookie);
  return answer;
}

/** Starts a conversion for `start`, which names the shared space for what's on calendar pages or is
 *  empty, or takes the next step of the one that was started. */
async function convert(request: Request): Promise<Response> {
  const refused = await refuseUnlessOwner(request);
  if (refused) return refused;
  let body: { start?: unknown };
  try {
    body = await request.json();
  } catch {
    return new Response("Send JSON.", { status: 400 });
  }
  const { start } = body;
  const step = await documentsOf(request).convert(typeof start === "string" ? { start } : {});
  if ("problem" in step) return new Response(step.problem, { status: 409 });
  return Response.json(step);
}

const privately = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

function page(html: string): Response {
  const headers = {
    ...privately,
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy":
      "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' blob:",
  };
  return new Response(html, { headers });
}

function picture(svg: string | null): Response {
  if (svg === null) return new Response(null, { status: 404, headers: privately });
  const headers = {
    ...privately,
    "Content-Type": "image/svg+xml",
    "Content-Security-Policy": "default-src 'none'",
  };
  return new Response(svg, { headers });
}
