import type { ReactNode } from "react";
import { Animated, StyleSheet, View, type ViewStyle } from "react-native";
import { useReduceMotion } from "../design/motion";
import { clipped } from "../design/styles";
import { colours } from "../design/tokens";
import { useLeavingPrint, usePrintIn } from "./place-swipe";

/** Part of what the desk prints, such as a view's list: it drifts and fades with a finger swiping
 *  along the view's title row, and prints top to bottom as its view opens from a swipe, or
 *  dissolves in with Reduce Motion on. */
export function Printed({ children }: { children: ReactNode }) {
  const leaving = useLeavingPrint();
  const { waiting, printed } = usePrintIn();
  return (
    <PrintedAs leaving={leaving} waiting={waiting} printed={printed}>
      {children}
    </PrintedAs>
  );
}

/** Part of what the desk prints, lying as `leaving` says while a finger swipes it, unprinted while
 *  `waiting`, and printing top to bottom as `printed` goes from 0 to 1, or dissolving in with
 *  Reduce Motion on. */
export function PrintedAs({
  leaving,
  waiting,
  printed,
  children,
}: {
  leaving: Animated.WithAnimatedValue<ViewStyle> | null;
  waiting: boolean;
  printed: Animated.Value | null;
  children: ReactNode;
}) {
  const reduce = useReduceMotion();
  const printing = waiting || printed !== null;
  const dissolving = reduce && printing ? { opacity: printed ?? 0 } : null;
  return (
    <View style={[styles.fill, printing ? styles.clipped : null]}>
      <Animated.View style={[styles.fill, leaving, dissolving]}>{children}</Animated.View>
      {printing && !reduce ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.unprinted,
            printed
              ? {
                  transform: [
                    { scaleY: printed.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) },
                  ],
                }
              : null,
          ]}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  clipped,
  unprinted: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colours.surface,
    transformOrigin: "50% 100%",
  },
});
