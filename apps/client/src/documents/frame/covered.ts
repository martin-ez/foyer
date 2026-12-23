import { use, useLayoutEffect } from "react";
import type { HostInstance } from "react-native";
import { useDesign } from "../design/design";
import { elementOf } from "../design/moved-view";
import { useColumn } from "./column";
import { PageTrailContext, useFrame } from "./frame-context";
import { PageUnderContext } from "./over-page";
import { Store, useStore } from "./store";
import { lastOf } from "./trail";

/** How much of the screen's bottom is covered by what someone is doing there, in points: the
 *  keyboard, or what's in its place, with the toolbar over it, or what can be done with the rows
 *  they hold or chose. */
export const covered = new Store(0);

/** The page whose column alone is covered so on a wide screen, by its id, or null while it's all
 *  across the screen. */
export const coveredPage = new Store<string | null>(null);

/** How much of the foot of the page a view is on is covered so, in points. On a wide screen, that's
 *  only so of the column someone uses. */
export function useCovered(): number {
  const { places } = useFrame();
  const { beside } = useDesign();
  const isColumn = useColumn() !== null;
  const { id } = lastOf(use(PageTrailContext));
  const isInUse = useStore(places.inUse) === id;
  const height = useStore(covered);
  if (!isColumn) return height;
  return isInUse ? Math.max(0, height - beside.bottom) : 0;
}

/** How much further up than `covered` a message covers the page someone uses, in points: 0 without
 *  one, or while it's only over the page beside. */
export const coveredByMessage = new Store(0);

/** How much further up than `useCovered` says a message covers the page a view is on, in points. */
export function useCoveredByMessage(): number {
  const isCovered = useCovered() > 0;
  const height = useStore(coveredByMessage);
  return isCovered ? height : 0;
}

/** Whether something covers the whole screen, such as an opened picture, and nothing under it can be
 *  reached. */
export const coveredWhole = new Store(false);

/** Counts a view along the bottom as covering the screen while it's there, with `under` more points
 *  below it. */
export function useCovers(view: { current: HostInstance | null }, under = 0) {
  const page = use(PageUnderContext);
  useLayoutEffect(() => coveredPage.set(page), [page]);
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
