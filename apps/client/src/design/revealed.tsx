import type { ReactNode } from "react";
import { type StyleProp, StyleSheet, type ViewStyle } from "react-native";
import type { Motion } from "./motion";
import type { Track } from "./moved-look";
import { MovedView } from "./moved-view";
import { clipped } from "./views";

/** What's in it, `width` points wide, shown from left to right as `shown` goes from 0 to 1 with the
 *  motion, as a pen draws it. */
export function Revealed({
  motion,
  shown,
  width,
  style,
  children,
}: {
  motion: Motion;
  shown: Track;
  width: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const hidden = shown.is.map((share) => (share - 1) * width);
  const window = { translateX: { at: shown.at, is: hidden } };
  const drawing = { translateX: { at: shown.at, is: hidden.map((x) => -x) } };
  return (
    <MovedView motion={motion} look={window} style={[styles.window, clipped, { width }, style]}>
      <MovedView motion={motion} look={drawing}>
        {children}
      </MovedView>
    </MovedView>
  );
}

const styles = StyleSheet.create({ window: { position: "absolute", pointerEvents: "none" } });
