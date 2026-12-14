import { type ReactNode, useLayoutEffect, useRef } from "react";
import { type HostInstance, type StyleProp, View, type ViewStyle } from "react-native";
import type { Motion, MovedElement } from "./compositor-motion";
import type { MovedLook } from "./moved-look";

export { Motion } from "./compositor-motion";

/** A view that `motion` moves as `look` says. Its own `style` lays it out but never moves it: it
 *  takes no transform or opacity. */
export function MovedView({
  motion,
  look,
  style,
  children,
}: {
  motion: Motion;
  look: MovedLook;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const view = useRef<HostInstance>(null);
  const looks = JSON.stringify(look);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `looks` stands for `look`'s content.
  useLayoutEffect(() => {
    const element = view.current as unknown as MovedElement | null;
    return element ? motion.bind(element, look) : undefined;
  }, [motion, looks]);
  return (
    <View ref={view} style={style}>
      {children}
    </View>
  );
}
