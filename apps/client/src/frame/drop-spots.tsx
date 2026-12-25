import { type ReactNode, useSyncExternalStore } from "react";
import { designOnInk, OwnDesign, useDesign } from "../design/design";
import { type DropSpot, droppingOn } from "./dropping";

const data = "drop-spot";

/** Makes a view a spot, with what it's given, and says whether held rows are over it now. */
export function useDropSpot(kind: DropSpot["kind"], id = ""): { isOver: boolean; spot: object } {
  const isOver = useSyncExternalStore(droppingOn.follow, () => {
    const over = droppingOn.get();
    return over?.kind === kind && over.id === id;
  });
  return { isOver, spot: id ? { dataSet: { dropSpot: `${kind} ${id}` } } : {} };
}

/** The spot that something on the screen is part of, or null. */
export function spotOf(element: Element | null): DropSpot | null {
  const spot = element?.closest(`[data-${data}]`);
  const [kind, id] = spot?.getAttribute(`data-${data}`)?.split(" ") ?? [];
  if (!spot || !id || (kind !== "place" && kind !== "level")) return null;
  return { kind, id, top: spot.getBoundingClientRect().top };
}

/** What a spot shows, which turns as pale as words on ink while held rows are over it. */
export function OnSpot({ isOver, children }: { isOver: boolean; children: ReactNode }) {
  const design = useDesign();
  return <OwnDesign design={isOver ? designOnInk(design) : design}>{children}</OwnDesign>;
}
