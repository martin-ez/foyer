import { type ReactNode, type Ref, useImperativeHandle, useLayoutEffect, useRef } from "react";
import {
  type HostInstance,
  type ScrollViewInstance,
  type StyleProp,
  View,
  type ViewStyle,
} from "react-native";
import type { Motion, MovedElement } from "./motion";
import type { MovedLook } from "./moved-look";
import { inertWhen } from "./views";

/** The element on the page that `view` is, for a motion to move. */
export function elementOf(view: HostInstance): MovedElement & HTMLElement {
  return view as unknown as MovedElement & HTMLElement;
}

/** The element that scrolls what's in `view`. */
export function scrollerOf(view: ScrollViewInstance | null): HTMLElement | null {
  const scroller = view?.getNativeScrollRef();
  return scroller ? elementOf(scroller as unknown as HostInstance) : null;
}

/** A view that `motion` moves as `look` says. Its own `style` lays it out, and takes no transform
 *  or opacity. While `inert`, it takes no touches and no focus. */
export function MovedView({
  motion,
  look,
  inert = false,
  style,
  children,
  ref,
}: {
  motion: Motion;
  look: MovedLook;
  inert?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  ref?: Ref<HostInstance>;
}) {
  const view = useRef<HostInstance>(null);
  useImperativeHandle(ref, () => view.current as HostInstance, []);
  const looks = JSON.stringify(look);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `looks` stands for `look`'s content.
  useLayoutEffect(() => {
    return view.current ? motion.bind(elementOf(view.current), look) : undefined;
  }, [motion, looks]);
  return (
    <View ref={view} {...inertWhen(inert)} style={style}>
      {children}
    </View>
  );
}
