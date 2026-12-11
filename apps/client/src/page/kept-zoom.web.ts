import type { PageKind } from "./page-bar";
import type { ZoomStep } from "./zoom-steps";

/** The step a kind of page was last left at in this browser, or null when it kept none, or keeps
 *  nothing. */
export function readKeptZoom(kind: PageKind): string | null {
  try {
    return localStorage.getItem(`zoom-${kind}`);
  } catch {
    return null;
  }
}

/** Keeps the step a kind of page was left at in this browser, for it to open at next time. */
export async function keepZoom(kind: PageKind, step: ZoomStep): Promise<void> {
  try {
    localStorage.setItem(`zoom-${kind}`, step);
  } catch {}
}
