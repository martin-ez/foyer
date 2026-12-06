import { useIsFocused } from "expo-router";
import { createContext, type ReactNode, use } from "react";
import { StyleSheet, View } from "react-native";

const ShownContext = createContext(true);

/** Keeps `children` and their state while hidden, as views do when another is in front, and shows
 *  them only while `shown` is on. */
export function KeptWhileHidden({ shown, children }: { shown: boolean; children: ReactNode }) {
  const parent = use(ShownContext);
  return (
    <ShownContext value={parent && shown}>
      <View style={shown ? styles.fill : styles.hidden}>{children}</View>
    </ShownContext>
  );
}

/** Whether the calling component's view is the one in front, so shown. */
export function useInFront(): boolean {
  return useIsFocused() && use(ShownContext);
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  hidden: { display: "none" },
});
