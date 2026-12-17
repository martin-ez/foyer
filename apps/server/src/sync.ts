import { signedOutCloseCode } from "@foyer/shared";
import { sessionCookie } from "./cookies";
import { type Household, syncConnectionHeaders } from "./household";
import { householdOf } from "./households";
import { sessionTokenIn } from "./signed-in";

/** Opens a device's sync connection once its request carries a live session, taking the web app's
 *  cookie only from the backend's own site. Without one, it opens and closes at once with
 *  `signedOutCloseCode`, unlike a network failure. Refused while the household can't check it. */
export async function handleSyncConnection(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (request.method !== "GET" || request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
    return new Response("Sync connections are WebSockets.", {
      status: 426,
      headers: { Upgrade: "websocket" },
    });
  }
  const carried = sessionTokenIn(request.headers);
  if (carried?.inCookie && request.headers.get("Origin") !== url.origin) {
    return new Response(null, { status: 403 });
  }
  const household = householdOf(request.headers, url);
  let session: Awaited<ReturnType<Household["sessionFor"]>> = null;
  try {
    session = carried && (await household.sessionFor(carried.token));
  } catch (error) {
    console.error(`Checking a sync connection's session failed: ${error}`);
    return new Response("The household can't be reached right now.", { status: 503 });
  }
  if (!carried || !session) return closedAtOnce(signedOutCloseCode, "Nobody is signed in.");

  const opened = await household.fetch(
    new Request(url, {
      headers: {
        Upgrade: "websocket",
        [syncConnectionHeaders.member]: session.member.id,
        [syncConnectionHeaders.session]: session.sessionId,
        "Accept-Language": request.headers.get("Accept-Language") ?? "",
      },
    }),
  );
  if (!session.renewed || !carried.inCookie) return opened;
  return new Response(null, {
    status: opened.status,
    webSocket: opened.webSocket,
    headers: { "Set-Cookie": sessionCookie(carried.token, url) },
  });
}

function closedAtOnce(code: number, reason: string): Response {
  const { 0: device, 1: backend } = new WebSocketPair();
  backend.accept();
  backend.close(code, reason);
  return new Response(null, { status: 101, webSocket: device });
}
