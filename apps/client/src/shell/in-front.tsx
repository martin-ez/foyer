import { useIsFocused } from "expo-router";
import { createContext, type ReactNode, use } from "react";
import { StyleSheet, View } from "react-native";
import type { Place } from "../cards/card-contents";

const ShownContext = createContext(true);

/** Whether layers lie in front of what's inside, so that its page isn't the one the device is on
 *  and its sheets wait until they're closed. */
export const CoveredContext = createContext(false);

/** Keeps `children` and their state while hidden, as views do when another is in front, and shows
 *  them only while `shown` is on. With `passing`, taps that miss them go to what's behind. */
export function KeptWhileHidden({
  shown,
  passing = false,
  children,
}: {
  shown: boolean;
  passing?: boolean;
  children: ReactNode;
}) {
  const parent = use(ShownContext);
  return (
    <ShownContext value={parent && shown}>
      <View style={shown ? (passing ? styles.passing : styles.fill) : styles.hidden}>
        {children}
      </View>
    </ShownContext>
  );
}

/** The place whose view holds what's inside, given by each place's view. */
export const ViewPlaceContext = createContext<Place | null>(null);

/** The place of the view the calling component is in, or null outside every place's view. */
export function useViewPlace(): Place | null {
  return use(ViewPlaceContext);
}

/** Whether the view in front takes touches and the keyboard's focus: not while the cards move
 *  over it, as when it's opened from them. */
export const ViewSettledContext = createContext(true);

/** Whether the calling component's view has settled in front, as `ViewSettledContext` says, so
 *  that the keyboard's focus can go into it. */
export function useViewSettled(): boolean {
  return useInFront() && use(ViewSettledContext);
}

/** Whether the calling component's view is the one in front, so shown. */
export function useInFront(): boolean {
  return useIsFocused() && use(ShownContext);
}

/** Whether layers lie in front of what calls this, as `CoveredContext` says. */
export function useCovered(): boolean {
  return use(CoveredContext);
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  passing: { flex: 1, pointerEvents: "box-none" },
  hidden: { display: "none" },
});
