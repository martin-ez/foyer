import { useSyncExternalStore } from "react";
import { LayoutAnimation } from "react-native";
import { followPalette } from "../../modules/foyer-ink";
import { paces } from "../design/tokens";
import { paletteOverFoot } from "./palette-foot";

let height = 0;
const listeners = new Set<() => void>();

followPalette((lying) => {
  const next = paletteOverFoot(lying);
  if (next === height) return;
  LayoutAnimation.configureNext(
    LayoutAnimation.create(
      paces.settle.duration,
      LayoutAnimation.Types.easeInEaseOut,
      LayoutAnimation.Properties.opacity,
    ),
  );
  height = next;
  for (const listener of listeners) listener();
});

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** How far iPadOS's palette of the Pencil's tools reaches up over the foot of the window, in points:
 *  0 while it's hidden or lies higher up. What's laid out from it moves as the palette comes, goes
 *  or is moved. */
export function usePaletteHeight(): number {
  return useSyncExternalStore(subscribe, () => height);
}

/** How far iPadOS's palette reaches up over the foot of the window now, in points. */
export function paletteHeightNow(): number {
  return height;
}
