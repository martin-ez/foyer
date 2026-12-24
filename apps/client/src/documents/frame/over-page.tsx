import { createContext, type ReactNode, use } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { designOnColumn, OwnDesign, useDesign } from "../design/design";
import type { ColumnBox } from "./columns";
import { useFrame } from "./frame-context";
import { useStore } from "./store";
import { lastOf } from "./trail";

/** Where the column of each page in sight stands on a wide screen, by the page's id, or null on a
 *  phone. */
export const ColumnsContext = createContext<ReadonlyMap<string, ColumnBox> | null>(null);

/** The page of a wide screen that a view lies over, by its id, or null when it lies over none. */
export const PageUnderContext = createContext<string | null>(null);

/** Lies over the page `id`, wherever that is, so that what's in it stands on that page without
 *  scrolling with it. Touches beside what's in it reach the page. */
export function OverPage({ id, children }: { id: string; children: ReactNode }) {
  const columns = use(ColumnsContext);
  const design = useDesign();
  const { beside } = design;
  const box = columns?.get(id);
  const place = box && {
    left: box.left,
    width: box.width,
    right: "auto" as const,
    top: beside.top,
    bottom: beside.bottom,
  };
  return (
    <OwnDesign design={box ? designOnColumn(design, "inbox", 0) : design}>
      <PageUnderContext value={box ? id : null}>
        <View style={[StyleSheet.absoluteFill, styles.over, place]}>{children}</View>
      </PageUnderContext>
    </OwnDesign>
  );
}

/** How wide the page is that a view lies over, or the screen, when it lies over none. */
export function useWidthUnder(): number {
  const { width } = useWindowDimensions();
  const box = use(ColumnsContext)?.get(use(PageUnderContext) ?? "");
  return box?.width ?? width;
}

/** Lies over the page of the way someone came that they touched last. */
export function OverPageInUse({ children }: { children: ReactNode }) {
  const { places } = useFrame();
  const { trail } = useStore(places.place);
  const inUse = useStore(places.inUse);
  const isOnWay = trail.some(({ id }) => id === inUse);
  return <OverPage id={isOnWay ? inUse : lastOf(trail).id}>{children}</OverPage>;
}

const styles = StyleSheet.create({ over: { zIndex: 40, pointerEvents: "box-none" } });
