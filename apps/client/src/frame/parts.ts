import { createContext, use, useCallback, useSyncExternalStore } from "react";
import type { HostInstance } from "react-native";
import { elementOf } from "../design/moved-view";
import { Store } from "./store";
import type { Step } from "./trail";

/** The mark and the name of an item, as its page or its row draws them. */
export type MarkAndName = { mark: HTMLElement | null; name: HTMLElement | null };

/** An item's row on a page: all of it, with its mark and name, and the part that `opens` its
 *  page. One that `standsApart` isn't a row of a list, but something like a day of a month, so
 *  it's never joined to the column beside. */
export type RowParts = MarkAndName & {
  id: string;
  row: HTMLElement | null;
  opens: HTMLElement | null;
  standsApart?: boolean;
  /** Whether the item's own row is another, so that this one can't be held, and the caret doesn't stop
   *  at it. */
  isShownAgain?: boolean;
};

/** What a move between pages takes hold of on one page. */
export type PageParts = {
  /** The whole page, from edge to edge. */
  page: HTMLElement | null;
  /** The paper under it, and what's on that, clipped to it. */
  sheet: HTMLElement | null;
  inside: HTMLElement | null;
  /** All that's on the page, which moves together. */
  moved: HTMLElement | null;
  /** Everything that scrolls but the paint. */
  words: HTMLElement | null;
  /** What's as wide as the page however wide that is: the paint of a place, and what's behind its
   *  bar. */
  paint: HTMLElement | null;
  behindBar: HTMLElement | null;
  /** What's at the end of the bar. */
  barEnd: HTMLElement | null;
  /** The colour that joins the row that's open to the column beside, while there is one. */
  joined: HTMLElement | null;
  /** The colour that joined a row to a column on its way off, while it goes. */
  left: HTMLElement | null;
  /** What scrolls. */
  scroll: HTMLElement | null;
  /** How tall what scrolls is at least, in points, for the page to scroll past the end of what's on
   *  it. */
  reach: Store<number>;
  /** The bar along the top. */
  bar: HTMLElement | null;
  /** The page's title, and whether it has a field to write in. */
  title: MarkAndName & { isWritten: boolean };
  /** The page's title as a heading, which takes the focus as the page opens. */
  heading: HTMLElement | null;
  /** What fades in once the page opens: everything but its title. */
  fading: Set<HTMLElement>;
  rows: Map<string, RowParts>;
  /** The page that's open beside this one from it, and how it was opened. */
  opened: Store<Step | null>;
  /** Whether any of the page is in sight, or all of it is under another. */
  inSight: Store<boolean>;
};

/** A page none of whose parts are on the screen yet. */
export function emptyParts(): PageParts {
  return {
    page: null,
    sheet: null,
    inside: null,
    moved: null,
    words: null,
    paint: null,
    behindBar: null,
    barEnd: null,
    joined: null,
    left: null,
    scroll: null,
    reach: new Store(0),
    bar: null,
    title: { mark: null, name: null, isWritten: false },
    heading: null,
    fading: new Set(),
    rows: new Map(),
    opened: new Store<Step | null>(null),
    inSight: new Store(true),
  };
}

/** The parts of the page a view is on. */
export const PagePartsContext = createContext<PageParts>(emptyParts());

/** A ref for a view that fades in as its page opens. */
export function useFading(): (view: HostInstance | null) => (() => void) | undefined {
  const { fading } = use(PagePartsContext);
  return useCallback(
    (view: HostInstance | null) => {
      if (!view) return;
      const element = elementOf(view);
      fading.add(element);
      return () => {
        fading.delete(element);
      };
    },
    [fading],
  );
}

type ViewParts = "page" | "sheet" | "inside" | "words" | "behindBar" | "barEnd";

/** A ref that keeps a view as the part `name` of its page. */
export function usePart(parts: PageParts, name: ViewParts): (view: HostInstance | null) => void {
  return useCallback(
    (view: HostInstance | null) => {
      parts[name] = view && elementOf(view);
    },
    [parts, name],
  );
}

/** The row of the page `id` on a page, by its key, or any other row of the same page. */
export function rowOf({ rows }: PageParts, id: string, key = id): RowParts | null {
  return rows.get(key) ?? [...rows.values()].find((row) => row.id === id) ?? null;
}

/** Whether the row `place` of the page `id` is the one whose page is open beside the page it's on.
 *  With `byLink`, whether that page was opened by following a link there. */
export function useIsOpened(id: string, place: string, byLink = false): boolean {
  const { opened } = use(PagePartsContext);
  return useSyncExternalStore(opened.follow, () => {
    const step = opened.get();
    if (step?.id !== id || (step.way === "link") !== byLink) return false;
    return step.row === undefined || step.row === place;
  });
}
