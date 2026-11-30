import type { PickedIn } from "./last-space";

/** The space last picked for something added from a view, which the browser keeps for this
 *  device, or null when none was picked or the browser keeps nothing. */
export async function readLastSpace(view: PickedIn): Promise<string | null> {
  try {
    return localStorage.getItem(`${view}-space`);
  } catch {
    return null;
  }
}

/** Keeps the space last picked for something added from a view in this browser. */
export async function keepLastSpace(view: PickedIn, spaceId: string): Promise<void> {
  try {
    localStorage.setItem(`${view}-space`, spaceId);
  } catch {}
}
