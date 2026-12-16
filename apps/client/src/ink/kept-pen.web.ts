const key = "pen-touched";

/** When a pen last touched a page in this browser, in milliseconds since 1970; or null when it
 *  kept none, or keeps nothing. */
export function readKeptPen(): number | null {
  try {
    const time = Number(localStorage.getItem(key) ?? Number.NaN);
    return Number.isFinite(time) ? time : null;
  } catch {
    return null;
  }
}

/** Keeps when a pen last touched a page in this browser. */
export async function keepPen(touchedAt: number): Promise<void> {
  try {
    localStorage.setItem(key, String(touchedAt));
  } catch {}
}
