import type { ReactNode, Ref } from "react";
import { type HostInstance, StyleSheet, View, type ViewStyle } from "react-native";
import { Drawing } from "../../design/drawing";
import type { Motion } from "../../design/motion";
import type { MovedLook } from "../../design/moved-look";
import { MovedView } from "../../design/moved-view";
import type { Box } from "./board-layout";

/** A part of a drawing in a view of its own, where it lies in `at`, with `scale` points for each unit.
 *  What's in it is drawn from its top left corner. */
export function DrawnPart({
  at,
  scale,
  style,
  children,
  ref,
}: {
  at: Box;
  scale: number;
  style?: ViewStyle | undefined;
  children: ReactNode;
  ref?: Ref<HostInstance>;
}) {
  return (
    <View ref={ref} style={[styles.part, laid(at, scale), style]}>
      <Drawn at={at} scale={scale}>
        {children}
      </Drawn>
    </View>
  );
}

/** A part of a drawing that `motion` moves as `look` says. */
export function MovedPart({
  at,
  scale,
  motion,
  look,
  style,
  children,
}: {
  at: Box;
  scale: number;
  motion: Motion;
  look: MovedLook;
  style?: ViewStyle | undefined;
  children: ReactNode;
}) {
  return (
    <MovedView motion={motion} look={look} style={[styles.part, laid(at, scale), style]}>
      <Drawn at={at} scale={scale}>
        {children}
      </Drawn>
    </MovedView>
  );
}

/** Where a box lies in points, for a view with a size of its own. */
export function laid({ x, y, width, height }: Box, scale: number): ViewStyle {
  return { left: x * scale, top: y * scale, width: width * scale, height: height * scale };
}

function Drawn({ at, scale, children }: { at: Box; scale: number; children: ReactNode }) {
  const { width, height } = at;
  return (
    <Drawing width={width * scale} height={height * scale} box={[width, height]}>
      {children}
    </Drawing>
  );
}

const styles = StyleSheet.create({ part: { position: "absolute", pointerEvents: "none" } });
