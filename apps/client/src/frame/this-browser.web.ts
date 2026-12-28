import type { Browser } from "./browser";
import { keptIn } from "./kept";
import { followSight } from "./sight";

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
    followSight((inSight) => (inSight ? back() : left()));
  },
  entries: keptIn(() => window.sessionStorage, "foyer-entries"),
  lastPlace: keptIn(() => window.localStorage, "foyer-last-place"),
  openedLately: keptIn(() => window.localStorage, "foyer-opened-lately"),
  madePuzzles: keptIn(() => window.localStorage, "foyer-puzzles"),
  halfwayPuzzles: keptIn(() => window.localStorage, "foyer-puzzle-halfway"),
  now: () => Date.now(),
};
