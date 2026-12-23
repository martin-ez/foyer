import { useLayoutEffect } from "react";
import type { HostInstance } from "react-native";
import { elementOf } from "../design/moved-view";
import { Store } from "./store";

/** How much of the screen's bottom is covered by what someone is doing there, in points: the
 *  keyboard, or what's in its place, with the toolbar over it, or what can be done with the rows
 *  they hold or chose. */
export const covered = new Store(0);

/** Whether something covers the whole screen, such as an opened picture, and nothing under it can be
 *  reached. */
export const coveredWhole = new Store(false);

/** Counts a view along the bottom as covering the screen while it's there, with `under` more points
 *  below it. */
export function useCovers(view: { current: HostInstance | null }, under = 0) {
  useLayoutEffect(() => {
    if (!view.current) return;
    const element = elementOf(view.current);
    const look = () => covered.set(element.offsetHeight + under);
    look();
    const sizes = new ResizeObserver(look);
    sizes.observe(element);
    return () => sizes.disconnect();
  }, [view, under]);
  useLayoutEffect(() => () => covered.set(0), []);
}
