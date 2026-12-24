import { useCallback } from "react";
import { type HostInstance, StyleSheet, View } from "react-native";
import { initialWindowMetrics, SafeAreaProvider } from "react-native-safe-area-context";
import { KeysView, sendPointers } from "../../../modules/documents";
import { lookAtClock } from "../household/clock";
import { NewApp } from "../new-app";
import { tagOf } from "./elements";
import { hasKeyboard, pressOnPage } from "./pressed-keys";
import { shortcuts } from "./shortcuts";
import { fingerDown, fingerUp } from "./taps";

/** The new app on the iPad, with what a browser's window does around it: pointers for touches, the
 *  keys of a keyboard, and a clock that's right once someone touches it. */
export function WholeApp() {
  const root = useCallback((view: HostInstance | null) => {
    if (view) setTimeout(() => sendPointers(tagOf(view)));
  }, []);
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <KeysView
        shortcuts={shortcuts}
        onKey={({ nativeEvent }) => pressOnPage(nativeEvent)}
        onAttached={({ nativeEvent }) => hasKeyboard.set(nativeEvent.attached)}
        style={StyleSheet.absoluteFill}
      >
        <View
          ref={root}
          collapsable={false}
          onTouchStartCapture={(event) => {
            lookAtClock();
            fingerDown(event);
          }}
          onTouchEnd={fingerUp}
          {...pointersReachListeners}
          style={StyleSheet.absoluteFill}
        >
          <NewApp />
        </View>
      </KeysView>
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
