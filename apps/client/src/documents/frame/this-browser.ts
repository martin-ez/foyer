import type { Browser, Kept } from "./browser";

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
  openedLately: keptIn(() => window.localStorage, "foyer-opened-lately"),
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
