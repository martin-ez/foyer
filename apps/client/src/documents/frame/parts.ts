import { createContext, use, useCallback } from "react";
import type { HostInstance } from "react-native";
import { elementOf } from "../design/moved-view";

/** The mark and the name of an item, as its page or its row draws them. */
export type MarkAndName = { mark: HTMLElement | null; name: HTMLElement | null };

/** An item's row on a page: all of it, with its mark and name, and the part that `opens` its
 *  page. */
export type RowParts = MarkAndName & {
  id: string;
  row: HTMLElement | null;
  opens: HTMLElement | null;
};

/** What a move between pages takes hold of on one page. */
export type PageParts = {
  /** The whole page, from edge to edge. */
  page: HTMLElement | null;
  /** All that's on the page, which moves together. */
  moved: HTMLElement | null;
  /** What scrolls. */
  scroll: HTMLElement | null;
  /** The bar along the top. */
  bar: HTMLElement | null;
  title: MarkAndName;
  /** The page's title as a heading, which takes the focus as the page opens. */
  heading: HTMLElement | null;
  /** What fades in once the page opens: everything but its title. */
  fading: Set<HTMLElement>;
  rows: Map<string, RowParts>;
};

/** A page none of whose parts are on the screen yet. */
export function emptyParts(): PageParts {
  return {
    page: null,
    moved: null,
    scroll: null,
    bar: null,
    title: { mark: null, name: null },
    heading: null,
    fading: new Set(),
    rows: new Map(),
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

/** The row of the page `id` on a page, by its key, or any other row of the same page. */
export function rowOf({ rows }: PageParts, id: string, key = id): RowParts | null {
  return rows.get(key) ?? [...rows.values()].find((row) => row.id === id) ?? null;
}
