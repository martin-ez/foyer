import type { ReactNode } from "react";
import { type StyleProp, View, type ViewStyle } from "react-native";

/** What `now` is. A browser's keyboard is gone before it says so, and what stood on it with it. */
export function useUntilDown<T>(now: T | null): { shown: T | null; leaves: (() => void) | null } {
  return { shown: now, leaves: null };
}

/** What stands on the keyboard on the screen. A browser says where that is only once it's there, so
 *  this goes there at once. */
export function OnKeyboard({
  style,
  children,
}: {
  under: number;
  leaves: (() => void) | null;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  return <View style={style}>{children}</View>;
}
