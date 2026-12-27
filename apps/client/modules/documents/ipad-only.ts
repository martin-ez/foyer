import { requireNativeView } from "expo";
import type { ComponentType, ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import type { PressedKey } from ".";

/** Keys that do something, which iPadOS lists by their `title` while someone holds ⌘. They can be
 *  pressed always, on the page but in no field that isn't a `WritingField`, or only in the words of
 *  one or of a row's. */
export type Shortcut = {
  key: string;
  alt?: boolean;
  meta?: boolean;
  shift?: boolean;
  title?: string;
  when: "always" | "page" | "words" | "row";
};

/** Hears a keyboard for the views in it: `shortcuts`, and every key while no field has the caret.
 *  The keys pressed in a `WritingField` go to that. */
export const KeysView: ComponentType<{
  shortcuts: readonly Shortcut[];
  onKey?: (event: { nativeEvent: PressedKey }) => void;
  /** Says whether a keyboard of its own is attached to the iPad. */
  onAttached?: (event: { nativeEvent: { attached: boolean } }) => void;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}> = requireNativeView("FoyerDocuments", "KeysView");

/** Lies over the whole window and calls `onRoom` with how much of its top to keep clear of the
 *  controls iPadOS lays over it, at first and whenever that changes. */
export const WindowControlsView: ComponentType<{
  onRoom: (event: { nativeEvent: { top: number } }) => void;
  style?: StyleProp<ViewStyle>;
}> = requireNativeView("FoyerDocuments", "WindowControlsView");
