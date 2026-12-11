import type { LetGoPoint } from "./tokens";

/** How long a flick of a row that `carries` goes on at its speed, in milliseconds, to find the
 *  rest it comes to: a quick flick passes several. */
export const flickCarriesMs = 400;

/** Where paper let go of at `at` comes to rest among `rests`, moving `speed` drag units a
 *  millisecond: flicked, at the next rest that way, or, where it `carries`, at the rest nearest
 *  where its speed would take it, the next one at least; past `letGoAt` of the way on from `from`,
 *  the rest it came from, at the next one; otherwise back at `from`. */
export function restAfterLetGo(
  rests: readonly number[],
  from: number,
  at: number,
  speed: number,
  letGoAt: LetGoPoint,
  carries = false,
): number {
  const sorted = [...new Set(rests)].sort((a, b) => a - b);
  const first = sorted[0];
  const last = sorted.at(-1);
  if (first === undefined || last === undefined) return at;
  if (at <= first) return first;
  if (at >= last) return last;
  const below = sorted.findLast((rest) => rest <= at) ?? first;
  const above = sorted.find((rest) => rest >= at) ?? last;
  if (below === above) return below;
  if (Math.abs(speed) >= letGoAt.flick) {
    const next = speed > 0 ? above : below;
    if (!carries) return next;
    const carried = at + speed * flickCarriesMs;
    const nearest = sorted.reduce((best, rest) =>
      Math.abs(rest - carried) < Math.abs(best - carried) ? rest : best,
    );
    return speed > 0 ? Math.max(next, nearest) : Math.min(next, nearest);
  }
  const across = above - below;
  const point =
    from <= below ? below + letGoAt.goesOnAt * across : above - letGoAt.goesOnAt * across;
  return at >= point ? above : below;
}

/** Whether paper moved from `before` to `now`, from the rest `from`, crossed a point where it
 *  would come to rest elsewhere if let go of slowly, either way. */
export function crossesLetGo(
  rests: readonly number[],
  from: number,
  before: number,
  now: number,
  letGoAt: LetGoPoint,
): boolean {
  return (
    restAfterLetGo(rests, from, before, 0, letGoAt) !== restAfterLetGo(rests, from, now, 0, letGoAt)
  );
}

/** How much of a drag past the first or last rest moves the paper, where it `slows`. */
export const shareOfADragPastTheEnds = 0.3;

/** Where paper dragged to `at` lies, past its first or last rest: stopped at it, or slowed down
 *  past it. */
export function pastTheEnds(rests: readonly number[], at: number, ends: "stop" | "slow"): number {
  if (rests.length === 0) return at;
  const first = Math.min(...rests);
  const last = Math.max(...rests);
  const slowed = ends === "slow" ? shareOfADragPastTheEnds : 0;
  if (at < first) return first + (at - first) * slowed;
  if (at > last) return last + (at - last) * slowed;
  return at;
}

/** How long a finger may rest before letting go, in milliseconds, for its speed still to count,
 *  and how far back its moves count toward that speed. */
export const stillMovingWithinMs = 80;

/** Tells how fast a finger moves along a drag, from where it was lately. */
export class FingerSpeed {
  #moves: { at: number; time: number }[] = [];

  /** Starts again, with the finger at `at` points at `time` milliseconds. */
  start(at: number, time: number): void {
    this.#moves = [{ at, time }];
  }

  /** Hears that the finger moved to `at` points at `time` milliseconds. */
  move(at: number, time: number): void {
    const lately = this.#moves.filter((then) => time - then.time <= stillMovingWithinMs);
    this.#moves = [...(lately.length > 0 ? lately : this.#moves.slice(-1)), { at, time }];
  }

  /** How fast the finger was moving when it let go at `time`, in points a millisecond: nothing
   *  once it has rested longer than `stillMovingWithinMs`. */
  at(time: number): number {
    const first = this.#moves[0];
    const last = this.#moves.at(-1);
    if (!first || !last || first === last || time - last.time > stillMovingWithinMs) return 0;
    return (last.at - first.at) / Math.max(1, last.time - first.time);
  }
}
