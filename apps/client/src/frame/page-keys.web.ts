import type { RefObject } from "react";
import type { TextInputInstance, TextInputProps } from "react-native";
import type { Key, PageKey } from "./key";

/** Hears the keys pressed anywhere on the page, until what it gives is called. */
export function followKeys(pressed: (key: PageKey) => void): () => void {
  window.addEventListener("keydown", pressed);
  return () => window.removeEventListener("keydown", pressed);
}

/** Hears the keys pressed anywhere before the page does, until what it gives is called. The page
 *  does nothing with those that `pressed` says it did something with. */
export function followKeysFirst(pressed: (key: Key) => boolean): () => void {
  const first = (event: KeyboardEvent) => {
    if (pressed(event)) event.stopPropagation();
  };
  window.addEventListener("keydown", first, true);
  return () => window.removeEventListener("keydown", first, true);
}

/** Has a field do what `press` does with its keys, which says whether it did anything, before the
 *  field and the page do. */
export function useKeysIn(
  _: RefObject<TextInputInstance | null>,
  press: (key: Key & { isComposing?: boolean }) => boolean,
) {
  const onKeyPress: TextInputProps["onKeyPress"] = (event) => {
    if (press(event.nativeEvent as unknown as KeyboardEvent)) event.preventDefault();
  };
  return { onKeyPress };
}
