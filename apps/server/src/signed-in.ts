import { Code, ConnectError, type HandlerContext } from "@connectrpc/connect";
import { readCookie, sessionCookie, sessionCookieName } from "./cookies";
import type { Household, Member } from "./household";
import { householdOf } from "./households";

export { householdNameOf } from "./households";

/** The session token a call carries: the iPad app's bearer token, or the web app's cookie. */
export function sessionTokenOf(
  context: HandlerContext,
): { token: string; inCookie: boolean } | null {
  return sessionTokenIn(context.requestHeader);
}

/** The session token a request's headers carry: the iPad app's bearer token, or the web app's
 *  cookie. */
export function sessionTokenIn(headers: Headers): { token: string; inCookie: boolean } | null {
  const bearer = headers.get("Authorization")?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (bearer) return { token: bearer, inCookie: false };
  const token = readCookie(headers, sessionCookieName);
  return token ? { token, inCookie: true } : null;
}

/** The household a call is for: on a local backend, the one the web session's household cookie
 *  names, and otherwise the one household. */
export function householdOfCall(
  context: Pick<HandlerContext, "requestHeader" | "url">,
): DurableObjectStub<Household> {
  return householdOf(context.requestHeader, new URL(context.url));
}

/** The member who made a call. Fails as unauthenticated when the call carries no session, or one
 *  that has ended. Renewing a web session renews its cookie too. */
export async function signedInMember(context: HandlerContext): Promise<Member> {
  const carried = sessionTokenOf(context);
  const session = carried && (await householdOfCall(context).sessionFor(carried.token));
  if (!carried || !session) throw new ConnectError("Nobody is signed in", Code.Unauthenticated);
  if (session.renewed && carried.inCookie) {
    context.responseHeader.append("Set-Cookie", sessionCookie(carried.token, new URL(context.url)));
  }
  return session.member;
}

/** The live session a request carries, with the cookie that renews it in the web app's browser when
 *  this use did, or null without one. */
export async function sessionIn(
  request: Pick<Request, "headers" | "url">,
): Promise<{ sessionId: string; member: Member; cookie: string | null } | null> {
  const url = new URL(request.url);
  const carried = sessionTokenIn(request.headers);
  const session = carried && (await householdOf(request.headers, url).sessionFor(carried.token));
  if (!carried || !session) return null;
  const { sessionId, member, renewed } = session;
  return {
    sessionId,
    member: { id: member.id, name: member.name },
    cookie: renewed && carried.inCookie ? sessionCookie(carried.token, url) : null,
  };
}

/** Whether a request can use the session it carries: a cookie only counts from the backend's own
 *  site, since browsers send it with other sites' WebSockets too. */
export function takesCookiesFrom(request: Pick<Request, "headers" | "url">): boolean {
  const inCookie = sessionTokenIn(request.headers)?.inCookie === true;
  return !inCookie || request.headers.get("Origin") === new URL(request.url).origin;
}
