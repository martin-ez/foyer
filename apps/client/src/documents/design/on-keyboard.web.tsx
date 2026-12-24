import type { ReactNode } from "react";
import { type StyleProp, View, type ViewStyle } from "react-native";

/** What stands on the keyboard on the screen. A browser says where that is only once it's there, so
 *  this goes there at once. */
export function OnKeyboard({
  style,
  children,
}: {
  under: number;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  return <View style={style}>{children}</View>;
}
