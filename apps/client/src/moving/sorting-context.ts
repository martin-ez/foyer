import { createContext, use } from "react";
import { useRead } from "../household/household-context";
import type { Paper } from "../writing/paper";
import type { Sorting } from "./sorting";

export const SortingContext = createContext<Sorting>(null as unknown as Sorting);

/** The Inbox someone sorts, one line at a time. */
export function useSorting(): Sorting {
  return use(SortingContext);
}

/** How a line of a page looks while someone sorts it: the one that's lit, or one that faded. Null
 *  while nobody does. */
export function useSorted(paper: Paper, id: string): "lit" | "faded" | null {
  return useRead(useSorting().lit, (lit) =>
    lit?.paper !== paper ? null : lit.id === id ? "lit" : "faded",
  );
}
