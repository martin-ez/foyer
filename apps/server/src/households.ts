import { env } from "cloudflare:workers";
import { householdCookieName, readCookie } from "./cookies";
import type { Documents } from "./documents/documents";
import { isLocalAddress, isLocalBackend } from "./local";

/** The name of the one household a deployment holds. */
export const theHouseholdName = "household";

/** Whether a name is one a local backend's household may have besides the one household: letters,
 *  digits and hyphens, as a web check's id. */
export function isHouseholdName(name: string): boolean {
  return /^[A-Za-z0-9-]{1,100}$/.test(name);
}

/** The name of the household a request is for. A local backend reached at this computer keeps a
 *  household for each web check, which the household cookie names. Every other request, and every
 *  request to a deployed backend, is for the one household. */
export function householdNameOf(headers: Headers, url: URL): string {
  if (!isLocalBackend() || !isLocalAddress(url)) return theHouseholdName;
  const named = readCookie(headers, householdCookieName);
  return named && isHouseholdName(named) ? named : theHouseholdName;
}

/** The household a request is for, as `householdNameOf` names it. */
export function householdOf({
  headers,
  url,
}: Pick<Request, "headers" | "url">): DurableObjectStub<Documents> {
  return householdNamed(householdNameOf(headers, new URL(url)));
}

/** The household with a name. */
export function householdNamed(name: string): DurableObjectStub<Documents> {
  return env.DOCUMENTS.getByName(name);
}

/** The one household a deployment holds. */
export function theHousehold(): DurableObjectStub<Documents> {
  return householdNamed(theHouseholdName);
}
