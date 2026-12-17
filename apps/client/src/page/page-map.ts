import type { PageSize } from "@foyer/shared";
import { createContext, useContext } from "react";
import { Animated } from "react-native";
import type { PagePart, Point } from "./sheet-camera";

/** How much of a page shows, as shares of its width and height from its top-left corner. */
export type ShownShares = { left: number; top: number; width: number; height: number };

/** The shares of `page` that `part` of it covers, within its edges. */
export function sharesOf(part: PagePart, page: PageSize): ShownShares {
  if (!(page.width > 0) || !(page.height > 0)) return { left: 0, top: 0, width: 1, height: 1 };
  const within = (from: number, length: number, of: number) => {
    const start = Math.min(1, Math.max(0, from / of));
    const end = Math.min(1, Math.max(0, (from + length) / of));
    return [start, end - start] as const;
  };
  const [left, width] = within(part.x, part.width, page.width);
  const [top, height] = within(part.y, part.height, page.height);
  return { left, top, width, height };
}

/** The point of a page `page` big that lies at `at` on a map of it `map` big, within its edges. */
export function pointOnMap(at: Point, map: { width: number; height: number }, page: PageSize) {
  const share = (position: number, length: number) =>
    length > 0 ? Math.min(1, Math.max(0, position / length)) : 0;
  return { x: share(at.x, map.width) * page.width, y: share(at.y, map.height) * page.height };
}

/** A page larger than the screen, which its map shows: how big it is. */
export type Mapped = { page: PageSize };

/** Where a page zoomed in lies, for the small map of it in its strip: which part shows, moved
 *  without rendering anyone, and, once it's larger than the screen, how big it is. The page lets
 *  the map move it to show another part. */
export class PageMap {
  /** The part that shows, as shares of the page. */
  readonly shown = {
    left: new Animated.Value(0),
    top: new Animated.Value(0),
    width: new Animated.Value(1),
    height: new Animated.Value(1),
  };
  #shares: ShownShares = { left: 0, top: 0, width: 1, height: 1 };
  #mapped: Mapped | null = null;
  #listeners = new Set<() => void>();
  #goTo: ((at: Point) => void) | null = null;

  /** Hears that the page, `page` big, shows `part` of it, and whether it's larger than the
   *  screen. */
  follow(part: PagePart, page: PageSize, larger: boolean): void {
    const shares = sharesOf(part, page);
    this.#shares = shares;
    this.shown.left.setValue(shares.left);
    this.shown.top.setValue(shares.top);
    this.shown.width.setValue(shares.width);
    this.shown.height.setValue(shares.height);
    const before = this.#mapped;
    const same =
      larger &&
      before !== null &&
      before.page.width === page.width &&
      before.page.height === page.height;
    if (same || (!larger && before === null)) return;
    this.#mapped = larger ? { page: { width: page.width, height: page.height } } : null;
    for (const listener of this.#listeners) listener();
  }

  /** The part of the page that shows now, as shares of it. */
  shares(): ShownShares {
    return this.#shares;
  }

  /** The page the map shows while it's larger than the screen, or null. */
  readonly mapped = (): Mapped | null => this.#mapped;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };

  /** Moves the page to show its point `at` in the middle of the screen. */
  goTo(at: Point): void {
    this.#goTo?.(at);
  }

  /** Lets the page be moved by the map, until the returned function is called. */
  movesWith(goTo: (at: Point) => void): () => void {
    this.#goTo = goTo;
    return () => {
      if (this.#goTo === goTo) this.#goTo = null;
    };
  }
}

/** The map of the page inside, which the page tells where it lies, if its layout has one. */
export const PageMapContext = createContext<PageMap | null>(null);

/** The map this view's page tells where it lies, if its layout has one. */
export function usePageMap(): PageMap | null {
  return useContext(PageMapContext);
}
