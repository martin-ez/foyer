import { useLayoutEffect, useRef } from "react";
import { type HostInstance, useWindowDimensions, View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { elementOf } from "../design/moved-view";
import { Words } from "../design/words";
import { widestOn } from "../frame/clear-of-sides";
import { useRead } from "../household/household-context";
import type { Point } from "./grip";
import { placeOfName } from "./held-name-place";
import { heldOnDays, isOverDays } from "./held-on-days";

type Size = { width: number; height: number };

let shown: { element: HTMLElement; name: Size; screen: Size } | null = null;

/** Puts the name of what's held under the mouse, or over the finger, that's at a point. */
export function placeHeldName(at: Point, byMouse: boolean) {
  if (!shown) return;
  const { x, y } = placeOfName(at, byMouse, shown);
  shown.element.style.transform = `translate(${x}px, ${y}px)`;
  shown.element.style.opacity = "1";
}

/** The name of what someone holds over a day itself, where nothing shows at which hour it goes. */
export function HeldName() {
  const { colours, grow } = useDesign();
  const styles = useStyles();
  const view = useRef<HostInstance>(null);
  const { width, height } = useWindowDimensions();
  const held = useRead(heldOnDays, (now) => {
    if (!now?.thing || now.thing.isRow || now.over === "hours" || isOverDays(now)) return null;
    return { name: now.thing.name, hue: now.thing.hue };
  });
  const isShown = held !== null;
  useLayoutEffect(() => {
    if (!isShown || !view.current) return;
    const element = elementOf(view.current);
    const name = { width: element.offsetWidth, height: element.offsetHeight };
    shown = { element, name, screen: { width, height } };
    return () => {
      shown = null;
    };
  }, [isShown, width, height]);
  if (!held) return null;
  const { block, blockEdge } = colours.hues[held.hue];
  return (
    <View
      ref={view}
      aria-hidden
      style={[
        styles.name,
        {
          maxWidth: Math.min(grow(200), widestOn(width)),
          borderColor: blockEdge,
          backgroundColor: block,
        },
      ]}
    >
      <Words kind="atHour" numberOfLines={1}>
        {held.name || "No name"}
      </Words>
    </View>
  );
}

const useStyles = stylesFrom(({ colours, grow, lines, radii, spacing }) => ({
  name: {
    position: "absolute",
    left: 0,
    top: 0,
    paddingVertical: spacing.close,
    paddingHorizontal: spacing.beside,
    borderWidth: lines.hair,
    borderRadius: radii.block,
    boxShadow: `0 ${grow(12)}px ${grow(24)}px ${grow(-8)}px ${colours.heldShadow}, 0 2px 5px ${colours.closeShadow}`,
    opacity: 0,
    pointerEvents: "none",
  },
}));
