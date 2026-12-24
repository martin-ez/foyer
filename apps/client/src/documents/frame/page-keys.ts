import { type RefObject, useEffect, useRef } from "react";
import type { TextInputInstance, TextInputProps } from "react-native";
import { followPressed } from "../ipad/pressed-keys";
import type { Key, PageKey } from "./key";

/** Hears the keys pressed anywhere on the page, until what it gives is called. */
export function followKeys(pressed: (key: PageKey) => void): () => void {
  return followPressed(pressed);
}

/** Hears the keys pressed anywhere before the page does, until what it gives is called. The page
 *  does nothing with those that `pressed` says it did something with. */
export function followKeysFirst(pressed: (key: Key) => boolean): () => void {
  return followPressed((key) => {
    if (pressed(key)) key.preventDefault();
  }, true);
}

/** Has a field do what `press` does with its keys, which says whether it did anything, before the
 *  field and the page do. iPadOS tells a field only of what's typed in it, so Escape and the arrows
 *  come by way of the page. */
export function useKeysIn(
  field: RefObject<TextInputInstance | null>,
  press: (key: Key & { isComposing?: boolean }) => boolean,
) {
  const latest = useRef(press);
  latest.current = press;
  useEffect(
    () =>
      followPressed((key) => {
        if (field.current?.isFocused() && latest.current(key)) key.preventDefault();
      }, true),
    [field],
  );
  const onSubmitEditing: TextInputProps["onSubmitEditing"] = () => {
    press({ ...plain, key: "Enter" });
  };
  return { onSubmitEditing };
}

const plain = { altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, repeat: false };
