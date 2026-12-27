import { type ReactNode, useCallback, useMemo, useState } from "react";
import { type HostInstance, StyleSheet, View } from "react-native";
import {
  initialWindowMetrics,
  SafeAreaInsetsContext,
  SafeAreaProvider,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { sendPointers } from "../../modules/documents";
import { KeysView, WindowControlsView } from "../../modules/documents/ipad-only";
import { App } from "../app";
import { lookAtClock } from "../household/clock";
import { tagOf } from "./elements";
import { hearsPointers } from "./pointers";
import { hasKeyboard, pressOnPage } from "./pressed-keys";
import { shortcuts } from "./shortcuts";
import { fingerDown, fingerUp } from "./taps";

/** The app on the iPad, with what a browser's window does around it: pointers for touches, the
 *  keys of a keyboard, a clock that's right once someone touches it, and room for the controls of
 *  its window. */
export function WholeApp() {
  const root = useCallback((view: HostInstance | null) => {
    if (view) setTimeout(() => sendPointers(tagOf(view)));
  }, []);
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <ClearOfControls>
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
            {...hearsPointers}
            style={StyleSheet.absoluteFill}
          >
            <App />
          </View>
        </KeysView>
      </ClearOfControls>
    </SafeAreaProvider>
  );
}

function ClearOfControls({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [controls, setControls] = useState(0);
  const clear = useMemo(
    () => ({ ...insets, top: Math.max(insets.top, controls) }),
    [insets, controls],
  );
  return (
    <SafeAreaInsetsContext value={clear}>
      <WindowControlsView
        onRoom={({ nativeEvent }) => setControls(nativeEvent.top)}
        style={StyleSheet.absoluteFill}
      />
      {children}
    </SafeAreaInsetsContext>
  );
}
