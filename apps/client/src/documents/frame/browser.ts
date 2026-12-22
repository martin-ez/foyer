import type { Entry } from "./browser-history";
import type { LastPlace } from "./opening";

/** What the places in Foyer need of the browser: its address, its history, and what it keeps for
 *  this tab and for this device. */
export type Browser = {
  /** The path of the address the browser is at. */
  pathname(): string;
  /** Where the entry the browser is at is in Foyer's entries, or null when it's not one yet. */
  at(): number | null;
  push(at: number, address: string): void;
  replace(at: number, address: string): void;
  go(by: number): void;
  /** Calls `popped` when the browser has gone to another entry, with whether it already showed the
   *  move itself, as some do for a swipe. */
  whenPopped(popped: (shownAlready: boolean) => void): void;
  /** Calls `left` as the page goes out of sight, and `back` as it comes into sight again. */
  whenSeen(seen: { left: () => void; back: () => void }): void;
  /** Foyer's entries in this tab, as it kept them. */
  entries: Kept<Entry[]>;
  /** Where someone last was on this device. */
  lastPlace: Kept<LastPlace>;
  now(): number;
};

/** Something the browser keeps, which it may refuse to, or lose. */
export type Kept<Value> = { read(): Value | null; write(value: Value): void };

/** The browser Foyer runs in. */
export const thisBrowser: Browser = {
  pathname: () => window.location.pathname,
  at: () => {
    const at: unknown = window.history.state?.foyer;
    return typeof at === "number" ? at : null;
  },
  push: (at, address) => window.history.pushState({ foyer: at }, "", address),
  replace: (at, address) => window.history.replaceState({ foyer: at }, "", address),
  go: (by) => window.history.go(by),
  whenPopped: (popped) => {
    window.addEventListener("popstate", (event) => popped(event.hasUAVisualTransition === true));
  },
  whenSeen: ({ left, back }) => {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") left();
      else back();
    });
  },
  entries: keptIn(() => window.sessionStorage, "foyer-entries"),
  lastPlace: keptIn(() => window.localStorage, "foyer-last-place"),
  now: () => Date.now(),
};

function keptIn<Value>(storage: () => Storage, name: string): Kept<Value> {
  return {
    read: () => {
      try {
        return JSON.parse(storage().getItem(name) ?? "null");
      } catch {
        return null;
      }
    },
    write: (value) => {
      try {
        storage().setItem(name, JSON.stringify(value));
      } catch {}
    },
  };
}
