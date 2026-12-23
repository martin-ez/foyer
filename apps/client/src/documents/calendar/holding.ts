import { addDays, type WhenValue } from "@foyer/shared/documents";
import type { Hue } from "../design/colours";
import { Motion } from "../design/motion";
import { holdMoving } from "../design/stillness";
import { leftEdge } from "../design/turning";
import { staysWithin } from "../frame/finger";
import { Store } from "../frame/store";
import { heldLength, heldStart } from "./day-layout";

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
  /** Where it starts, in minutes, and its column, or null for something without an hour. */
  on: { at: number; column: number; columns: number } | null;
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

const takesHold = 340;
const mouseTakes = 4;
const carriesAfter = 30;
const scrollsBy = 6;
const nearEnds = 60;
const taskStep = 30;
const aboveHours = 0.75;
const underFinger = 0.3;

/** Something held over a day's timeline with a finger, once it stayed for a moment, or with a
 *  mouse. It goes from place to place under the finger, to the day before or after at the screen's
 *  edges, and the page scrolls for it near its ends. */
export class Holding {
  readonly held = new Store<Held | null>(null);
  /** How far from the top of what turns the held thing is, in points. */
  readonly top = new Motion(0);
  readonly #ground: () => Ground | null;
  readonly #turn: (by: number) => void;
  readonly #lifted: () => void;
  readonly #dropped: (held: Held) => void;
  #letGo: (() => void) | null = null;
  #wasHeld = false;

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
    this.#letGo?.();
    if (event.button !== 0) return;
    const { pointerId } = event;
    const byMouse = event.pointerType === "mouse";
    const from = { x: event.clientX, y: event.clientY };
    let at = from;
    let frame = 0;
    let still = () => {};
    const lift = () => {
      const ground = this.#ground();
      if (!ground) return end();
      const { day } = ground;
      const moves = thing.on && thing.on.at + (sized ? thing.minutes : 0);
      const grab = moves === null ? 0 : minutesAt(ground, from.y) - moves;
      this.#wasHeld = true;
      this.#lifted();
      navigator.vibrate?.(8);
      ground.window.setPointerCapture(pointerId);
      still = holdMoving();
      this.held.set({ ...thing, from: day, day, at: thing.on?.at ?? null, sized });
      let atEdge = 0;
      const follow = () => {
        const now = this.#ground();
        const held = this.held.get();
        if (now && held) {
          scrollNear(now, from.y, at.y);
          const by = sized ? 0 : at.x < leftEdge ? -1 : at.x > window.innerWidth - leftEdge ? 1 : 0;
          atEdge = by === 0 ? 0 : atEdge + 1;
          this.#follow(now, held, at.y, grab);
          if (atEdge > carriesAfter && now.day === held.day) {
            atEdge = -carriesAfter;
            this.held.set({ ...(this.held.get() ?? held), day: addDays(held.day, by) });
            this.#turn(by);
          }
        }
        frame = requestAnimationFrame(follow);
      };
      follow();
    };
    const timer = byMouse ? undefined : setTimeout(lift, takesHold);
    const end = () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      still();
      for (const [name, listener] of listeners) document.removeEventListener(name, listener);
      document.removeEventListener("keydown", pressed, true);
      this.#letGo = null;
      const held = this.held.get();
      this.held.set(null);
      return held;
    };
    const moved = (now: PointerEvent) => {
      if (now.pointerId !== pointerId) return;
      at = { x: now.clientX, y: now.clientY };
      if (this.held.get()) return;
      const far = Math.hypot(at.x - from.x, at.y - from.y);
      if (byMouse && far > mouseTakes) lift();
      else if (!byMouse && far > staysWithin) end();
    };
    const wentUp = (now: PointerEvent) => {
      if (now.pointerId !== pointerId) return;
      const held = end();
      if (held) this.#dropped(held);
    };
    const pressed = (key: KeyboardEvent) => {
      if (key.key !== "Escape" || !this.held.get()) return;
      key.stopPropagation();
      end();
    };
    const listeners = [
      ["pointermove", moved],
      ["pointerup", wentUp],
      ["pointercancel", (now: PointerEvent) => now.pointerId === pointerId && end()],
    ] as [string, (event: Event) => void][];
    for (const [name, listener] of listeners) document.addEventListener(name, listener);
    document.addEventListener("keydown", pressed, true);
    this.#letGo = end;
  }

  /** Keeps the page from scrolling, and what's under the finger from being pressed, while something
   *  is held in `window`, until what it gives is called. */
  guard(window: HTMLElement): () => void {
    const stopsScroll = (event: Event) => {
      if (this.held.get()) event.preventDefault();
    };
    const touched = () => {
      this.#wasHeld = false;
    };
    const stopsPress = (event: Event) => {
      if (!this.#wasHeld) return;
      this.#wasHeld = false;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener("touchmove", stopsScroll, { passive: false });
    window.addEventListener("contextmenu", stopsScroll);
    window.addEventListener("pointerdown", touched, true);
    window.addEventListener("click", stopsPress, true);
    return () => {
      window.removeEventListener("touchmove", stopsScroll);
      window.removeEventListener("contextmenu", stopsScroll);
      window.removeEventListener("pointerdown", touched, true);
      window.removeEventListener("click", stopsPress, true);
      this.#letGo?.();
    };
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
