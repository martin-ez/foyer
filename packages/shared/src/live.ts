/** How many times a second a device may send where it's pointing, at most. */
export const pointsPerSecond = 4;

/** When the household's daily limit for positions lifts, after it was reached at `now`: the next
 *  midnight UTC, when the free plan's count of daily requests starts again. */
export function liveLimitLiftsAt(now: number): number {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1);
}

/** How long someone keeps a line of typed text they're writing in once they stop typing, in
 *  milliseconds: after this, others can write there. */
export const lockSilence = 10_000;

/** How often a device says again that its person is writing in a line while they type, in
 *  milliseconds, well within `lockSilence`. */
export const lockRenewal = 5_000;
