import type { Member } from "@foyer/shared/gen/foyer/member/v1/member_pb";
import { forgetMember, keepMember, readKeptMember } from "../sync/browser-signed-in";

/** The web app keeps no session token: the browser holds the session in a cookie that scripts
 *  can't read, and sends it on every call. */
export async function readSessionToken(): Promise<string | null> {
  return null;
}

/** Does nothing on the web, where the backend sets the session's cookie. */
export async function keepSessionToken(_token: string): Promise<void> {}

/** Does nothing on the web, where the backend removes the session's cookie when signing out. */
export async function forgetSessionToken(): Promise<void> {}

/** The member signed in on this browser, which it keeps to open as them without waiting for the
 *  backend, or null when it keeps none. */
export function readSignedInMember(): Promise<Member | null> {
  return readKeptMember();
}

/** Keeps the member signed in on this browser, in place of anyone kept before. */
export function keepSignedInMember(member: Member): Promise<void> {
  return keepMember(member);
}

/** Forgets the member signed in on this browser, and the spaces kept beside them. */
export function forgetSignedInMember(): Promise<void> {
  return forgetMember();
}
