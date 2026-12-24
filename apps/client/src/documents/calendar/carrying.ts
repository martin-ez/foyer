import { dayOf, lastDayOf, shownIn } from "@foyer/shared/documents";
import { tapFinger } from "../design/haptics";
import { clock } from "../household/clock";
import { placeAt, scrollHours } from "./day-grounds";
import { Grip, type Point } from "./grip";
import { placeHeldName } from "./held-name";
import {
  carriedTo,
  drawnFrom,
  type HeldOnDays,
  type HeldThing,
  heldOnDays,
  isOverDays,
  type Taken,
  takenAt,
} from "./held-on-days";
import type { Holdable } from "./holdable";
import type { Holds } from "./holding";
import { ScreenEdges } from "./screen-edges";

/** Holds what's on days side by side: carries it from one place of them to another, and at the
 *  screen's edges on to the days past them, changes when it ends, or draws something new over hours
 *  or over whole days. */
export class Carrying implements Holds {
  readonly #window: () => HTMLElement | null;
  readonly #lifted: () => void;
  readonly #turn: (by: number) => void;
  readonly #dropped: (held: HeldOnDays) => void;
  readonly #grip = new Grip();

  constructor({
    window,
    lifted,
    turn,
    dropped,
  }: {
    /** The page it's all on. */
    window: () => HTMLElement | null;
    lifted: () => void;
    /** Turns to the days after, or to those before for -1. */
    turn: (by: number) => void;
    dropped: (held: HeldOnDays) => void;
  }) {
    this.#window = window;
    this.#lifted = lifted;
    this.#turn = turn;
    this.#dropped = dropped;
  }

  /** Follows a finger or a mouse that came down on something, to carry it, or its end when
   *  `sized`. */
  press(event: PointerEvent, thing: Holdable, sized: boolean) {
    const from = { x: event.clientX, y: event.clientY };
    this.#hold(event, () => {
      const place = placeAt(from, true);
      if (!place) return null;
      return takenAt(withDays(thing), sized ? "ends" : "moves", place);
    });
  }

  /** Follows a mouse that came down where there's nothing, to draw something new from there. Over
   *  whole days, that starts once it's on another day. */
  draw(event: PointerEvent) {
    if (event.pointerType !== "mouse") return;
    const place = placeAt({ x: event.clientX, y: event.clientY });
    if (!place) return;
    const isElsewhere = (at: Point) => {
      const now = placeAt(at);
      return now !== null && now.day !== place.day;
    };
    this.#hold(event, () => drawnFrom(place), place.over === "hours" ? undefined : isElsewhere);
  }

  /** Whether the last press only ended what someone was doing. */
  get onlyStopped(): boolean {
    return this.#grip.onlyStopped;
  }

  /** Keeps the page from scrolling, and what's under the finger from being pressed, while something
   *  is held in `window`, until what it gives is called. `stops` says whether a press only ends what
   *  someone was doing. */
  guard(window: HTMLElement, stops: (event: PointerEvent) => boolean): () => void {
    return this.#grip.guard(window, stops);
  }

  #hold(event: PointerEvent, take: () => Taken | null, isLifted?: (at: Point) => boolean) {
    const window = this.#window();
    if (!window) return;
    const from = { x: event.clientX, y: event.clientY };
    const edges = new ScreenEdges();
    let taken: Taken | null = null;
    this.#grip.press(event, window, {
      ...(isLifted ? { isLifted } : {}),
      lift: () => {
        taken = take();
        if (!taken) return false;
        this.#lifted();
        heldOnDays.set(taken.held);
        return true;
      },
      follow: (at) => {
        const held = heldOnDays.get();
        if (!held || !taken) return;
        if (held.over === "hours") scrollHours(at, from);
        const place = placeAt(at, true);
        const next = place && carriedTo(taken, place);
        if (next && !isSame(next, held)) {
          heldOnDays.set(next);
          tapFinger();
        }
        placeHeldName(at, event.pointerType === "mouse");
        const by = staysOnDay(held) ? 0 : edges.past(at.x);
        if (by !== 0) this.#turn(by);
      },
      letGo: (dropped) => {
        const held = heldOnDays.get();
        heldOnDays.set(null);
        if (dropped && held) this.#dropped(held);
      },
    });
  }
}

function staysOnDay(held: HeldOnDays): boolean {
  return held.does !== "moves" && !isOverDays(held);
}

function withDays(thing: Holdable): HeldThing {
  const shown = shownIn(thing.when, clock.get().timeZone);
  return { ...thing, first: dayOf(shown.starts), last: lastDayOf(shown) };
}

function isSame(one: HeldOnDays, other: HeldOnDays): boolean {
  return (
    one.over === other.over &&
    one.day === other.day &&
    one.last === other.last &&
    one.at === other.at &&
    one.minutes === other.minutes
  );
}
