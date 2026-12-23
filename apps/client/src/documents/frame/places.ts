import { addressOf, pageAt } from "./address";
import type { Browser } from "./browser";
import {
  type Entry,
  entriesGoingTo,
  entriesGoingUp,
  entriesOpening,
  entriesTurning,
  entriesWithLayers,
  nextChange,
} from "./browser-history";
import type { OpenThings } from "./open-things";
import { entriesAtOpening, leftLongAgo } from "./opening";
import { Store } from "./store";
import {
  backFrom,
  keyOf,
  lastOf,
  type Step,
  type Trail,
  upTo,
  withOpened,
  withTurned,
} from "./trail";

/** Where someone is: the way they came, and whether to show it without a move, as when the browser
 *  has already shown one. */
export type Place = { trail: Trail; instant: boolean };

const today: Trail = [{ id: "today", way: "place" }];
const browserTakes = 1000;

/** Where someone is in Foyer and how they got there. It keeps the browser's address and history in
 *  step, so its Back closes what's open one thing at a time, and remembers where they left off on
 *  this device. */
export class Places {
  readonly place: Store<Place>;
  /** Whether the address Foyer opened at names a page there isn't. */
  readonly openedAtNothing: boolean;
  #browser: Browser;
  #open: OpenThings;
  #entries: Entry[];
  #at: number;
  #wanted: Entry[];
  #going: ReturnType<typeof setTimeout> | null = null;
  #due = false;

  constructor(browser: Browser, open: OpenThings, wayTo: (id: string) => Trail | null) {
    this.#browser = browser;
    this.#open = open;
    const kept = browser.entries.read();
    const at = browser.at();
    const tab = at !== null && kept?.[at] ? kept.slice(0, at + 1) : null;
    const asked = pageAt(browser.pathname());
    this.openedAtNothing = asked !== null && !wayTo(asked);
    this.#wanted = entriesWithLayers(
      entriesAtOpening({
        asked,
        tab,
        last: browser.lastPlace.read(),
        now: browser.now(),
        today,
        wayTo,
      }),
      0,
    );
    this.#entries = tab && kept ? kept : [];
    this.#at = tab ? tab.length - 1 : 0;
    this.place = new Store<Place>({ trail: this.#wantedTrail(), instant: true });
    browser.whenPopped((shownAlready) => this.#popped(shownAlready));
    browser.whenSeen({ left: () => this.#remember(), back: () => this.#seenAgain() });
    open.open.follow(() => this.#layersChanged());
    this.#sync();
    this.#remember();
  }

  /** Opens a page from the one someone is on, from its row or by a link. */
  open(id: string, way: "row" | "link", row?: string) {
    const { trail } = this.place.get();
    const step: Step = row ? { id, way, row } : { id, way };
    const next = withOpened(trail, step);
    if (next.length <= trail.length) return this.#goUp(next);
    this.#wanted = entriesOpening(this.#wanted, next);
    this.#show(next);
  }

  /** Turns the page someone is on into another, such as a day into the next. It takes the page's
   *  place on the way there and in the browser's history. */
  turnTo(id: string) {
    const next = withTurned(this.place.get().trail, id);
    this.#wanted = entriesTurning(this.#wanted, next);
    this.#show(next, true);
  }

  /** Goes to a page by the way that leads to it, as from the menu or from search, closing what's
   *  open. */
  goTo(trail: Trail) {
    this.#open.closeAll();
    if (keyOf(trail) === keyOf(this.place.get().trail)) return;
    this.#wanted = entriesGoingTo(this.#wanted, trail);
    this.#show(trail);
  }

  /** Goes up to the page at `index` of the way someone came. */
  goUpTo(index: number) {
    this.#goUp(upTo(this.place.get().trail, index));
  }

  /** Closes what's open over the page, one thing at a time, and then the page itself. On a place of
   *  the menu with nothing open there's nothing to close, and it says so. */
  back(): boolean {
    if (this.#open.closeFirst()) return true;
    const up = backFrom(this.place.get().trail);
    if (up) this.#goUp(up);
    return up !== null;
  }

  #goUp(trail: Trail) {
    this.#wanted = entriesGoingUp(this.#wanted, trail);
    this.#show(trail);
  }

  #show(trail: Trail, instant = false) {
    this.#syncOncePerTouch();
    this.place.set({ trail, instant });
    this.#remember();
  }

  #layersChanged() {
    this.#wanted = entriesWithLayers(this.#wanted, this.#open.open.get().length);
    this.#syncOncePerTouch();
  }

  #popped(shownAlready: boolean) {
    const at = this.#browser.at();
    const entry = at === null ? undefined : this.#entries[at];
    if (at === null || !entry) return;
    this.#at = at;
    if (this.#going) {
      clearTimeout(this.#going);
      this.#going = null;
      this.#sync();
      return;
    }
    const elsewhere = keyOf(entry.trail) !== keyOf(this.place.get().trail);
    this.#wanted = entriesWithLayers(this.#entries.slice(0, at + 1), 0);
    const staysOpen = elsewhere ? 0 : entry.layers;
    while (this.#open.open.get().length > staysOpen) this.#open.closeFirst();
    this.#layersChanged();
    if (elsewhere) this.#show(entry.trail, shownAlready);
  }

  #seenAgain() {
    const last = this.#browser.lastPlace.read();
    if (last && leftLongAgo(last, this.#browser.now())) {
      this.#open.closeAll();
      if (keyOf(this.place.get().trail) !== keyOf(today)) {
        this.#wanted = entriesOpening(this.#wanted, today);
        this.#show(today, true);
      }
    }
    this.#remember();
  }

  #remember() {
    this.#browser.lastPlace.write({ trail: this.place.get().trail, at: this.#browser.now() });
  }

  #wantedTrail(): Trail {
    return this.#wanted.at(-1)?.trail ?? today;
  }

  #syncOncePerTouch() {
    if (this.#due) return;
    this.#due = true;
    queueMicrotask(() => {
      this.#due = false;
      this.#sync();
    });
  }

  #sync() {
    if (this.#going) return;
    const change = nextChange(this.#entries.slice(0, this.#at + 1), this.#wanted);
    if (!change) {
      this.#browser.entries.write(this.#entries);
      return;
    }
    if ("go" in change) {
      this.#going = setTimeout(() => this.#startOverFromHere(), browserTakes);
      this.#browser.go(change.go);
      return;
    }
    const entry = "push" in change ? change.push : change.replace;
    const address = addressOf(lastOf(entry.trail).id, this.#browser.pathname());
    const first = this.#browser.at() === null;
    const after = "push" in change ? [] : this.#entries.slice(change.at + 1);
    this.#entries = [...this.#entries.slice(0, change.at), entry, ...after];
    this.#at = change.at;
    if ("push" in change && !first) this.#browser.push(change.at, address);
    else this.#browser.replace(change.at, address);
    this.#sync();
  }

  #startOverFromHere() {
    this.#going = null;
    this.#entries = this.#wanted.slice(-1);
    this.#at = 0;
    this.#wanted = this.#entries;
    const { id } = lastOf(this.#wantedTrail());
    this.#browser.replace(0, addressOf(id, this.#browser.pathname()));
    this.#browser.entries.write(this.#entries);
  }
}
