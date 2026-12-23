import { foundLineStays } from "../design/stays";
import { Store } from "../frame/store";

/** The line of a page that search opened it at, which stays tinted for a moment, or null. */
export const foundLine = new Store<{ pageId: string; lineId: string } | null>(null);

let leaving: ReturnType<typeof setTimeout> | undefined;

/** Tints a line of a page for a moment. */
export function tintLine(pageId: string, lineId: string) {
  foundLine.set({ pageId, lineId });
  clearTimeout(leaving);
  leaving = setTimeout(() => foundLine.set(null), foundLineStays);
}
