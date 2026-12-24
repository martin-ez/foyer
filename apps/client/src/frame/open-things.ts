import { useEffect, useRef } from "react";
import { Store } from "./store";

/** What can be open over a page, in the order that going back closes it: a question first, then
 *  what the toolbar opened, then typing, a selection or sorting, then search, a picture, the menu
 *  or a card. */
export const closingOrder = ["question", "panel", "writing", "layer"] as const;

/** Something open over the page. */
export type OpenThing = { kind: (typeof closingOrder)[number]; close: () => void };

/** What's open over the page, in the order it was opened. */
export class OpenThings {
  readonly open = new Store<readonly OpenThing[]>([]);

  /** Adds something that opened, until what it gives is called. */
  add(thing: OpenThing): () => void {
    this.open.set([...this.open.get(), thing]);
    return () => this.open.set(this.open.get().filter((other) => other !== thing));
  }

  /** Closes the one thing that closes first, the last opened of its kind, and says whether there
   *  was one. */
  closeFirst(): boolean {
    const things = this.open.get();
    const kind = closingOrder.find((each) => things.some((thing) => thing.kind === each));
    const first = things.findLast((thing) => thing.kind === kind);
    if (!first) return false;
    this.open.set(things.filter((thing) => thing !== first));
    first.close();
    return true;
  }

  /** Closes everything, as when someone goes to another place. */
  closeAll() {
    while (this.closeFirst()) {}
  }
}

/** What's open over the page. */
export const openThings = new OpenThings();

/** Counts something as open over the page while `on`, so that going back calls `close` before it
 *  leaves the page. */
export function useOpenThing(kind: OpenThing["kind"], on: boolean, close: () => void) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!on) return;
    return openThings.add({ kind, close: () => latest.current() });
  }, [kind, on]);
}
