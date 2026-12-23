import { addDays, type WhenValue } from "@foyer/shared/documents";
import type { Hue } from "../design/colours";
import { Motion } from "../design/motion";
import { leftEdge } from "../design/turning";
import { staysWithin } from "../frame/finger";
import { Store } from "../frame/store";
import { heldLength, heldStart } from "./day-layout";
import { Grip } from "./grip";

/** Where something lies across its day, as styles say it. */
export type Lies = { left: string; width: string };

/** Takes hold of something that someone pressed, or of its end when `sized`. */
export type Holds = {
  press: (event: PointerEvent, thing: Holdable, sized: boolean) => void;
};

/** What someone can hold: a date of an item, where the timeline has it, or that it's not on it. */
export type Holdable = {
  id: string;
  place: string;
  occurrence: string;
  when: WhenValue;
  name: string;
  hue: Hue;
  /** How long it lasts there, in minutes. */
  minutes: number;
  /** Where it starts, in minutes, and how it lies across its day, or null for something without an
   *  hour. */
  on: { at: number; lies: Lies } | null;
  /** Whether it can only be on a day, as a bill is, and never at an hour. */
  isTimeless?: boolean;
};

/** What someone holds, and where they hold it now: a day, and how many minutes into it, or null
 *  above the hours. While it's `sized`, only its end moves. */
export type Held = Holdable & { from: string; day: string; at: number | null; sized: boolean };

/** Where the page someone holds something over is. */
export type Ground = {
  day: string;
  firstHour: number;
  /** How tall an hour is, in points. */
  hourTall: number;
  /** The timeline, what turns to other days around it, and what scrolls it. */
  hours: HTMLElement;
  window: HTMLElement;
  scroll: HTMLElement;
  /** How much of the screen's top the bar takes, and of its bottom, what lies over the page. */
  under: { top: number; bottom: number };
};

const carriesAfter = 30;
const scrollsBy = 6;
const nearEnds = 60;
const taskStep = 30;
const aboveHours = 0.75;
const underFinger = 0.3;

/** Something held over a day's timeline with a finger, once it stayed for a moment, or with a
 *  mouse. It goes from place to place under the finger, to the day before or after at the screen's
 *  edges, and the page scrolls for it near its ends. */
export class Holding implements Holds {
  readonly held = new Store<Held | null>(null);
  /** How far from the top of what turns the held thing is, in points. */
  readonly top = new Motion(0);
  readonly #ground: () => Ground | null;
  readonly #turn: (by: number) => void;
  readonly #lifted: () => void;
  readonly #dropped: (held: Held) => void;
  readonly #grip = new Grip();

  constructor({
    ground,
    turn,
    lifted,
    dropped,
  }: {
    ground: () => Ground | null;
    /** Turns to the day after, or to the one before for -1. */
    turn: (by: number) => void;
    lifted: () => void;
    dropped: (held: Held) => void;
  }) {
    this.#ground = ground;
    this.#turn = turn;
    this.#lifted = lifted;
    this.#dropped = dropped;
  }

  /** Follows a finger or a mouse that came down on something, to hold it, or its lower edge when
   *  `sized`. */
  press(event: PointerEvent, thing: Holdable, sized: boolean) {
    const window = this.#ground()?.window;
    if (!window) return;
    const from = { x: event.clientX, y: event.clientY };
    let grab = 0;
    let atEdge = 0;
    this.#grip.press(event, window, {
      lift: () => {
        const ground = this.#ground();
        if (!ground) return false;
        const { day } = ground;
        const moves = thing.on && thing.on.at + (sized ? thing.minutes : 0);
        grab = moves === null ? 0 : minutesAt(ground, from.y) - moves;
        this.#lifted();
        this.held.set({ ...thing, from: day, day, at: thing.on?.at ?? null, sized });
        return true;
      },
      follow: ({ x, y }) => {
        const [ground, held] = [this.#ground(), this.held.get()];
        if (!ground || !held) return;
        scrollNear(ground, from.y, y);
        const isAtEnd = x > globalThis.innerWidth - leftEdge;
        const by = sized ? 0 : x < leftEdge ? -1 : isAtEnd ? 1 : 0;
        atEdge = by === 0 ? 0 : atEdge + 1;
        this.#follow(ground, held, y, grab);
        if (atEdge > carriesAfter && ground.day === held.day) {
          atEdge = -carriesAfter;
          this.held.set({ ...(this.held.get() ?? held), day: addDays(held.day, by) });
          this.#turn(by);
        }
      },
      letGo: (dropped) => {
        const held = this.held.get();
        this.held.set(null);
        if (dropped && held) this.#dropped(held);
      },
    });
  }

  /** Keeps the page from scrolling, and what's under the finger from being pressed, while something
   *  is held in `window`, until what it gives is called. */
  guard(window: HTMLElement): () => void {
    return this.#grip.guard(window);
  }

  #follow(ground: Ground, held: Held, y: number, grab: number) {
    const minutes = minutesAt(ground, y);
    const { firstHour, hourTall, hours, window } = ground;
    const place = (): Pick<Held, "at" | "minutes"> => {
      if (held.isTimeless) return { at: null, minutes: held.minutes };
      if (held.sized) return { at: held.at, minutes: heldLength(held.at ?? 0, minutes - grab) };
      if (y < hours.getBoundingClientRect().top - nearHours) {
        return { at: null, minutes: held.minutes };
      }
      const at = held.on
        ? heldStart(minutes - grab, firstHour)
        : heldStart(minutes, firstHour, taskStep);
      return { at, minutes: held.minutes };
    };
    const next = place();
    if (next.at !== held.at || next.minutes !== held.minutes) this.held.set({ ...held, ...next });
    const from = window.getBoundingClientRect().top;
    const start = hours.getBoundingClientRect().top - from;
    if (next.at !== null) this.top.set(start + 1 + (next.at / 60 - firstHour) * hourTall);
    else this.top.set(held.on ? start - aboveHours * hourTall : y - from - underFinger * hourTall);
  }
}

const nearHours = 6;

function minutesAt({ hours, hourTall, firstHour }: Ground, y: number): number {
  return ((y - hours.getBoundingClientRect().top) / hourTall + firstHour) * 60;
}

function scrollNear({ scroll, under }: Ground, from: number, y: number) {
  const { top, bottom } = scroll.getBoundingClientRect();
  const goesTo = Math.abs(y - from) > staysWithin ? Math.sign(y - from) : 0;
  if (goesTo < 0 && y < top + under.top + nearEnds) scroll.scrollTop -= scrollsBy;
  else if (goesTo > 0 && y > bottom - under.bottom - nearEnds) scroll.scrollTop += scrollsBy;
}
