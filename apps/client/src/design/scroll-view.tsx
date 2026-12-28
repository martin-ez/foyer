import { type ComponentProps, useLayoutEffect, useRef } from "react";
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  // biome-ignore lint/style/noRestrictedImports: the app's own is made from it.
  ScrollView as ReactNativeScrollView,
} from "react-native";

/** A view that scrolls what's in it, and says where it's scrolled to only while it's there. In a
 *  browser, React Native's also says so after it has gone, and then that it's at its start. */
export function ScrollView({ onScroll, ...props }: ComponentProps<typeof ReactNativeScrollView>) {
  const isThere = useRef(false);
  useLayoutEffect(() => {
    isThere.current = true;
    return () => {
      isThere.current = false;
    };
  }, []);
  const scrolled = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (isThere.current) onScroll?.(event);
  };
  return <ReactNativeScrollView {...props} {...(onScroll ? { onScroll: scrolled } : {})} />;
}
