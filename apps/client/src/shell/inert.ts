import { Platform } from "react-native";

/** Props that keep a view and all inside it from taking touches, clicks or the focus on the web,
 *  where `pointerEvents` "none" alone still lets a view inside it ask for them with "auto". On
 *  the iPad, "none" is enough. */
export function inertOnWeb(inert: boolean): { inert?: true } {
  return Platform.OS === "web" && inert ? { inert: true } : {};
}
