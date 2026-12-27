import type { ReactNode } from "react";
import { type StyleProp, StyleSheet, type ViewStyle } from "react-native";
import type { Motion } from "./motion";
import type { Track } from "./moved-look";
import { MovedView } from "./moved-view";
import { clipped } from "./views";

/** What's in it, `width` points wide, shown from left to right as `shown` goes from 0 to 1 with the
 *  motion, as a pen draws it, or the other way with `from` the right. It can fade with the motion too,
 *  as `opacity` says. */
export function Revealed({
  motion,
  shown,
  from = "left",
  opacity,
  width,
  style,
  children,
}: {
  motion: Motion;
  shown: Track;
  from?: "left" | "right";
  opacity?: Track;
  width: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const aside = from === "left" ? -width : width;
  const hidden = shown.is.map((share) => (1 - share) * aside);
  const window = {
    translateX: { at: shown.at, is: hidden },
    ...(opacity ? { opacity } : {}),
  };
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
