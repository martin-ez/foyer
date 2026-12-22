import { BudgetKind } from "../gen/foyer/documents/v1/budget_pb";
import { isId } from "../id";
import type { ChangeValue } from "./actions";
import type { PictureFile } from "./picture";

/** The backend's address for the new app's sync connections, which are WebSockets. */
export const syncPath = "/new/sync";

/** What a sync connection's address calls the id the device made as its app opened. */
export const deviceParameter = "device";

/** The codes the household closes a sync connection with, unlike a connection that drops. */
export const syncCloseCodes = {
  /** The connection carries no session, or one that has ended: the device waits for a sign-in. */
  signedOut: 4401,
  /** The same device connected again, so this connection is an old one. */
  replaced: 4409,
  /** A daily limit of the free plan is reached: the device waits until `limitsLiftAt`. */
  limitReached: 4429,
} as const;

/** How long a line stays held once its person stops typing, in milliseconds. */
export const holdLifetime = 60_000;

/** How many times a second a device may send what its person is typing, at most. */
export const typingsPerSecond = 4;

/** When the free plan's daily limits start again after `now`: the next midnight UTC. */
export function limitsLiftAt(now: number): number {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1);
}

/** The address one of a picture's files is fetched from, on the backend's own site. */
export function picturePath(pictureId: string, file: PictureFile): string {
  return `/new/pictures/${pictureId}/${file}`;
}

/** The picture and file an address from `picturePath` names, or null for any other address. */
export function pictureAt(path: string): { pictureId: string; file: PictureFile } | null {
  const [, pictureId, file] = path.match(/^\/new\/pictures\/([^/]+)\/(picture|thumbnail)$/) ?? [];
  return pictureId && file ? { pictureId, file: file as PictureFile } : null;
}

/** Whether a change can't wait on the device for a connection: sharing a space, and changing the
 *  Budget's plan, but for ticking its bills. `inPlan` says whether an item or a line is at the top
 *  of the Budget. Changing words that are already there needs one too, which a device knows from
 *  what it hasn't sent. */
export function needsConnection(change: ChangeValue, inPlan: (id: string) => boolean): boolean {
  switch (change.case) {
    case "itemTick":
    case "itemUntick":
      return false;
    case "spaceSetShared":
    case "budgetSetAmount":
    case "budgetSetKind":
    case "debtSetStatement":
    case "debtDeleteStatement":
    case "draftCreate":
    case "draftRename":
    case "draftChange":
    case "draftUndoChange":
    case "draftUndoStatement":
    case "draftDiscard":
    case "draftApply":
    case "draftFromVersion":
      return true;
    case "itemCreate":
      return change.value.budget !== undefined;
    case "lineCreate":
      return change.value.budgetKind !== BudgetKind.UNSPECIFIED;
    default:
      return idsChangedBy(change).some(inPlan);
  }
}

/** The ids of what a change makes or changes, leaving out the document something goes in. */
export function idsChangedBy(change: ChangeValue): string[] {
  return idsIn(change, false);
}

/** Whether a change is to something with one of these ids, or puts something in it. While a change
 *  waits, those that follow and build on it have to wait too. */
export function buildsOn(change: ChangeValue, ids: ReadonlySet<string>): boolean {
  return idsIn(change, true).some((id) => ids.has(id));
}

function idsIn(change: ChangeValue, withParent: boolean): string[] {
  return Object.entries(change.value ?? {}).flatMap(([field, value]) =>
    typeof value === "string" && isId(value) && (withParent || field !== "parentId") ? [value] : [],
  );
}
