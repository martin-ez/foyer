import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { Motion } from "./motion";
import { MovedView } from "./moved-view";
import { paces } from "./tokens";

const farthest = 2_000;
const lifted = { translateY: { at: [-farthest, farthest], is: [-farthest, farthest] } };

/** What stands on the keyboard on the screen, which covers `under` points, and goes up and down with
 *  it. */
export function OnKeyboard({
  under,
  style,
  children,
}: {
  under: number;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const [motion] = useState(() => new Motion(0));
  const last = useRef(under);
  useLayoutEffect(() => {
    const by = under - last.current;
    last.current = under;
    if (by === 0) return;
    motion.set(motion.value + by);
    motion.to(0, paces.keyboard);
  }, [motion, under]);
  return (
    <MovedView motion={motion} look={lifted} style={style}>
      {children}
    </MovedView>
  );
}
