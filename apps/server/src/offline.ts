import { isLocalBackend } from "./local";

const offlineUntil = new Map<string, number>();

/** Has a local backend refuse a member's sync connections for some seconds from now, as if their
 *  devices had lost their connection, even once the idle household has left memory. Zero seconds
 *  ends it. Does nothing on a deployed backend. */
export function takeOfflineLocally(memberId: string, seconds: number, now: number): void {
  if (!isLocalBackend()) return;
  if (seconds > 0) offlineUntil.set(memberId, now + seconds * 1000);
  else offlineUntil.delete(memberId);
}

/** Whether a local backend refuses a member's sync connections now. */
export function isOfflineLocally(memberId: string, now: number): boolean {
  const until = offlineUntil.get(memberId);
  if (until === undefined) return false;
  if (until > now) return true;
  offlineUntil.delete(memberId);
  return false;
}
