import { env } from "cloudflare:workers";
import { deviceParameter, isId, syncCloseCodes } from "@foyer/shared/documents";
import { householdNameOf, sessionIn, takesCookiesFrom } from "../signed-in";
import { connectionHeaders, type Documents } from "./documents";
import { isDailyLimit } from "./limits";

/** The new store of the household a request is for. */
export function documentsOf(
  request: Pick<Request, "headers" | "url">,
): DurableObjectStub<Documents> {
  return env.DOCUMENTS.getByName(householdNameOf(request.headers, new URL(request.url)));
}

/** Opens a device's sync connection once its request carries a live session, taking the web app's
 *  cookie only from the backend's own site. Without a session, or while a daily limit is reached,
 *  the connection opens and closes at once with one of `syncCloseCodes`, unlike one that drops. */
export async function handleDocumentsSync(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (request.method !== "GET" || request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
    const headers = { Upgrade: "websocket" };
    return new Response("Sync connections are WebSockets.", { status: 426, headers });
  }
  const deviceId = url.searchParams.get(deviceParameter) ?? "";
  if (!isId(deviceId)) return new Response("Which device is this?", { status: 400 });
  if (!takesCookiesFrom(request)) return new Response(null, { status: 403 });
  try {
    const session = await sessionIn(request);
    if (!session) return closedAtOnce(syncCloseCodes.signedOut, "Nobody is signed in.");
    const opened = await documentsOf(request).fetch(
      new Request(url, {
        headers: {
          Upgrade: "websocket",
          [connectionHeaders.memberId]: session.member.id,
          [connectionHeaders.memberName]: encodeURIComponent(session.member.name),
          [connectionHeaders.sessionId]: session.sessionId,
          [connectionHeaders.deviceId]: deviceId,
          "Accept-Language": request.headers.get("Accept-Language") ?? "",
        },
      }),
    );
    if (!session.cookie) return opened;
    const headers = { "Set-Cookie": session.cookie };
    return new Response(null, { status: opened.status, webSocket: opened.webSocket, headers });
  } catch (error) {
    if (isDailyLimit(error)) {
      return closedAtOnce(syncCloseCodes.limitReached, "A daily limit is reached.");
    }
    console.error(`Opening a sync connection failed: ${error}`);
    return new Response("The household can't be reached right now.", { status: 503 });
  }
}

function closedAtOnce(code: number, reason: string): Response {
  const { 0: device, 1: backend } = new WebSocketPair();
  backend.accept();
  backend.close(code, reason);
  return new Response(null, { status: 101, webSocket: device });
}
