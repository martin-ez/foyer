import { addressOf, pageAt } from "./address";
import type { Browser } from "./browser";
import {
  type Entry,
  entriesGoingTo,
  entriesGoingUp,
  entriesOpening,
  entriesReopening,
  entriesTurning,
  entriesWithLayers,
  nextChange,
} from "./browser-history";
import type { Library } from "./library";
import type { OpenThings } from "./open-things";
import { entriesAtOpening, leftLongAgo } from "./opening";
import { Store } from "./store";
import {
  backFrom,
  companionOf,
  firstShown,
  keyOf,
  lastOf,
  openedFrom,
  type Step,
  type Trail,
  upTo,
  withTurned,
} from "./trail";

/** Where someone is: the way they came, and whether to show it without a move, as when the browser
 *  has already shown one. */
export type Place = { trail: Trail; instant: boolean };

const today: Trail = [{ id: "today", way: "place" }];
const browserTakes = 1000;

/** Where someone is in Foyer and how they got there. It keeps the browser's address and history in
 *  step, so its Back closes what's open one thing at a time, and remembers where they left off on
 *  this device. A wide screen shows the last few pages of the way there side by side. */
export class Places {
  readonly place: Store<Place>;
  /** The page someone touched last of those they see, which is where they add something. */
  readonly inUse: Store<string>;
  #fit = 1;
  /** Whether the address Foyer opened at names a page there isn't. */
  readonly openedAtNothing: boolean;
  #browser: Browser;
  #open: OpenThings;
  readonly #pages: Pick<Library, "besideOf" | "isWhole">;
  #entries: Entry[];
  #at: number;
  #wanted: Entry[];
  #going: ReturnType<typeof setTimeout> | null = null;
  #due = false;

  constructor(
    browser: Browser,
    open: OpenThings,
    wayTo: (id: string) => Trail | null,
    pages: Pick<Library, "besideOf" | "isWhole">,
  ) {
    this.#browser = browser;
    this.#open = open;
    this.#pages = pages;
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
    this.inUse = new Store(lastOf(this.#wantedTrail()).id);
    browser.whenPopped((shownAlready) => this.#popped(shownAlready));
    browser.whenSeen({ left: () => this.#remember(), back: () => this.#seenAgain() });
    open.open.follow(() => this.#layersChanged());
    this.#sync();
    this.#remember();
  }

  /** Says how many pages the window shows side by side. */
  fits(pages: number) {
    this.#fit = pages;
    this.use(this.inUse.get());
  }

  /** Whether someone sees the page `id`. */
  isShown(id: string): boolean {
    const { trail } = this.place.get();
    const companion = this.#fit > 1 ? companionOf(trail, this.#pages.besideOf) : [];
    const inSight = trail.slice(this.#firstShown(trail));
    return [...inSight, ...companion].some((step) => step.id === id);
  }

  /** Says that someone touched the page `id`, or the last one when they don't see it. */
  use(id: string) {
    const used = this.isShown(id) ? id : lastOf(this.place.get().trail).id;
    if (this.inUse.get() !== used) this.inUse.set(used);
  }

  /** Opens a page from the page `from`, from its `row` there or by a link, closing what was open
   *  after that page. Without one, it's from the last page. Someone who `stays` goes on with the
   *  page they opened it from, where both show. */
  open(id: string, way: Exclude<Step["way"], "place">, row?: string, from?: string, stays = false) {
    const { trail } = this.place.get();
    const step: Step = row ? { id, way, row } : { id, way };
    const at = from === undefined ? -1 : trail.findIndex((each) => each.id === from);
    const index = at < 0 ? trail.length - 1 : at;
    const next = openedFrom(trail, index, step);
    const used = stays ? (trail[index]?.id ?? id) : id;
    if (next === trail) return this.use(used);
    if (keyOf(next) === keyOf(trail)) {
      this.#wanted = entriesReopening(this.#wanted, next);
      this.#entries = entriesReopening(this.#entries, next);
      return this.#show(next, { instant: true, used });
    }
    if (next.length <= index + 1) return this.#goUp(next);
    const above = index < trail.length - 1 ? this.#entriesUpTo(index) : this.#wanted;
    this.#wanted = entriesOpening(above, next);
    this.#show(next, { used });
  }

  /** Turns the page `from`, or the last one, into another, such as a day into the next, closing what
   *  was open after it. It takes the page's place on the way there and in the browser's history. */
  turnTo(id: string, from?: string) {
    const { trail } = this.place.get();
    const at = trail.findIndex((step) => step.id === from);
    const index = at < 0 ? trail.length - 1 : at;
    const next = withTurned(upTo(trail, index), id);
    const above = index < trail.length - 1 ? this.#entriesUpTo(index) : this.#wanted;
    this.#wanted = entriesTurning(above, next);
    this.#show(next, { instant: true });
  }

  /** Goes to a page by the way that leads to it, as from the menu or from search, closing what's
   *  open. */
  goTo(trail: Trail) {
    this.#open.closeAll();
    if (keyOf(trail) === keyOf(this.place.get().trail)) return;
    this.#wanted = entriesGoingTo(this.#wanted, trail);
    this.#show(trail);
  }

  /** Goes to a place of the menu. From deep inside that place on a wide screen it goes back up to
   *  it, and what fits after it stays open. */
  goToPlace(id: string) {
    const { trail } = this.place.get();
    const isDeepInside = this.#fit > 1 && trail[0].id === id && trail.length > this.#fit;
    if (!isDeepInside || this.#open.open.get().length > 0) return this.goTo([{ id, way: "place" }]);
    this.goUpTo(0);
  }

  /** Goes up to the page at `index` of the way someone came, with as many after it as the window
   *  shows. What's deeper closes. */
  goUpTo(index: number) {
    const { trail } = this.place.get();
    if (index < this.#firstShown(trail)) {
      this.#goUp(upTo(trail, Math.min(index + this.#fit, trail.length - 1) - 1));
    }
    const step = trail[index];
    if (step) this.use(step.id);
  }

  /** Closes the page at `index` of the way someone came, and those after it. */
  closeFrom(index: number) {
    this.#goUp(upTo(this.place.get().trail, index - 1));
  }

  /** Closes what's open over the page, one thing at a time, and then the page itself. On a place of
   *  the menu with nothing open there's nothing to close, and it says so. */
  back(): boolean {
    if (this.#open.closeFirst()) return true;
    const up = backFrom(this.place.get().trail);
    if (up) this.#goUp(up);
    return up !== null;
  }

  #firstShown(trail: Trail): number {
    return firstShown(trail, this.#fit, this.#pages.isWhole(lastOf(trail).id));
  }

  #goUp(trail: Trail) {
    this.#wanted = entriesGoingUp(this.#wanted, trail);
    this.#show(trail);
  }

  #entriesUpTo(index: number): Entry[] {
    return entriesGoingUp(this.#wanted, upTo(this.place.get().trail, index));
  }

  #show(trail: Trail, { instant = false, used = lastOf(trail).id } = {}) {
    this.#syncOncePerTouch();
    this.place.set({ trail, instant });
    this.use(used);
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
    if (elsewhere) this.#show(entry.trail, { instant: shownAlready });
  }

  #seenAgain() {
    const last = this.#browser.lastPlace.read();
    if (last && leftLongAgo(last, this.#browser.now())) {
      this.#open.closeAll();
      if (keyOf(this.place.get().trail) !== keyOf(today)) {
        this.#wanted = entriesOpening(this.#wanted, today);
        this.#show(today, { instant: true });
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
    const address = addressOf(lastOf(entry.trail).id);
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
    this.#browser.replace(0, addressOf(id));
    this.#browser.entries.write(this.#entries);
  }
}
