import { env } from "cloudflare:workers";
import { isLocalBackend } from "./local";

/** Whether the email is on the allowlist of a household, named by its id: the `HOUSEHOLD_MEMBERS`
 *  secret. Emails are compared ignoring case and surrounding spaces. A missing or malformed
 *  allowlist lets nobody in, and logs why without logging its contents. */
export function isOnAllowlist(email: string, household: string): boolean {
  const allowlist = readAllowlist(env.HOUSEHOLD_MEMBERS);
  if ("problem" in allowlist) {
    console.error(`${allowlist.problem}, so nobody can sign in. ${expectedFormat}`);
    return false;
  }
  return allowlist.members.has(normalize(email)) && !wasRemovedLocally(email, household);
}

/** Whether the email has left the allowlist of a household, named by its id, so its member leaves
 *  the household. Unlike `isOnAllowlist`, which then lets nobody in, a missing, malformed or empty
 *  allowlist has nobody leave, since leaving gives away their shared spaces' calendars for good. */
export function hasLeftAllowlist(email: string, household: string): boolean {
  const allowlist = readAllowlist(env.HOUSEHOLD_MEMBERS);
  if ("problem" in allowlist || allowlist.members.size === 0) return false;
  return !allowlist.members.has(normalize(email)) || wasRemovedLocally(email, household);
}

/** Takes an email off the allowlist of one household of a local backend, named by its id, until
 *  the backend restarts, as if it were taken out of `HOUSEHOLD_MEMBERS`, so web checks can have a
 *  member leave. Does nothing on a deployed one. */
export function removeFromAllowlistLocally(email: string, household: string): void {
  if (!isLocalBackend()) return;
  const removed = removedLocally.get(household) ?? new Set<string>();
  removedLocally.set(household, removed.add(normalize(email)));
}

const removedLocally = new Map<string, Set<string>>();

function wasRemovedLocally(email: string, household: string): boolean {
  return removedLocally.get(household)?.has(normalize(email)) ?? false;
}

const expectedFormat = 'It should be a JSON list of email addresses, such as ["name@example.com"].';

function readAllowlist(value: string | undefined): { members: Set<string> } | { problem: string } {
  if (value === undefined || value.trim() === "") return { problem: "HOUSEHOLD_MEMBERS isn't set" };
  let members: unknown;
  try {
    members = JSON.parse(value);
  } catch {
    return { problem: "HOUSEHOLD_MEMBERS isn't valid JSON" };
  }
  if (!Array.isArray(members) || !members.every(isEmailAddress)) {
    return { problem: "HOUSEHOLD_MEMBERS isn't a list of email addresses" };
  }
  return { members: new Set(members.map(normalize)) };
}

function isEmailAddress(value: unknown): value is string {
  return typeof value === "string" && /^[^@\s]+@[^@\s]+$/.test(value.trim());
}

function normalize(email: string): string {
  return email.trim().toLowerCase();
}
