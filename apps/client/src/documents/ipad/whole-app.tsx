import { type ReactNode, useCallback, useMemo, useState } from "react";
import { type HostInstance, StyleSheet, View } from "react-native";
import {
  initialWindowMetrics,
  SafeAreaInsetsContext,
  SafeAreaProvider,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { sendPointers, WindowControlsView } from "../../../modules/documents";
import { lookAtClock } from "../household/clock";
import { NewApp } from "../new-app";
import { tagOf } from "./elements";
import { hearsPointers } from "./pointers";

/** The new app on the iPad, with what a browser's window does around it: pointers for touches, a
 *  clock that's right once someone touches it, and room for the controls of its window. */
export function WholeApp() {
  const root = useCallback((view: HostInstance | null) => {
    if (view) setTimeout(() => sendPointers(tagOf(view)));
  }, []);
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <ClearOfControls>
        <View
          ref={root}
          collapsable={false}
          onTouchStartCapture={lookAtClock}
          {...hearsPointers}
          style={StyleSheet.absoluteFill}
        >
          <NewApp />
        </View>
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
