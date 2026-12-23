import { createContext, use } from "react";

/** The column of a wide screen that a page is: how wide and tall it is, and what closes it, unless
 *  it's the first there is. */
export type Column = { width: number; height: number; onClose: (() => void) | null };

/** The column the views in it are on, or null on a phone, where the page is the whole screen. */
export const ColumnContext = createContext<Column | null>(null);

/** The column a view is on, or null on a phone. */
export function useColumn(): Column | null {
  return use(ColumnContext);
}
