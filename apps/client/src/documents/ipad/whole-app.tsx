import { useCallback } from "react";
import { type HostInstance, StyleSheet, View } from "react-native";
import { initialWindowMetrics, SafeAreaProvider } from "react-native-safe-area-context";
import { sendPointers } from "../../../modules/documents";
import { lookAtClock } from "../household/clock";
import { NewApp } from "../new-app";
import { tagOf } from "./elements";

/** The new app on the iPad, with what a browser's window does around it: pointers for touches, and
 *  a clock that's right once someone touches it. */
export function WholeApp() {
  const root = useCallback((view: HostInstance | null) => {
    if (view) setTimeout(() => sendPointers(tagOf(view)));
  }, []);
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <View
        ref={root}
        collapsable={false}
        onTouchStartCapture={lookAtClock}
        {...pointersReachListeners}
        style={StyleSheet.absoluteFill}
      >
        <NewApp />
      </View>
    </SafeAreaProvider>
  );
}

const nothing = () => {};

const pointersReachListeners = {
  onPointerDown: nothing,
  onPointerMove: nothing,
  onPointerUp: nothing,
  onPointerCancel: nothing,
};
