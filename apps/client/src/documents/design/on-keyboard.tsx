import { type ReactNode, useCallback, useLayoutEffect, useRef, useState } from "react";
import type { HostInstance, StyleProp, ViewStyle } from "react-native";
import { Motion } from "./motion";
import { elementOf, MovedView } from "./moved-view";
import { paces } from "./tokens";

const farthest = 2_000;
const lifted = { translateY: { at: [-farthest, farthest], is: [-farthest, farthest] } };

/** What `now` is, or what it was last while what stands on the keyboard for it goes down with that.
 *  Then `leaves` is what to call once it's gone. */
export function useUntilDown<T>(now: T | null): { shown: T | null; leaves: (() => void) | null } {
  const [isGone, setGone] = useState(true);
  const last = useRef(now);
  if (now !== null) last.current = now;
  const isThere = now !== null;
  useLayoutEffect(() => {
    if (isThere) setGone(false);
  }, [isThere]);
  const leaves = useCallback(() => setGone(true), []);
  if (isThere) return { shown: now, leaves: null };
  return isGone ? { shown: null, leaves: null } : { shown: last.current, leaves };
}

/** What stands on the keyboard on the screen, which covers `under` points. It comes up with the
 *  keyboard, goes up and down with it, and goes down with it for good once there's a `leaves`. */
export function OnKeyboard({
  under,
  leaves,
  style,
  children,
}: {
  under: number;
  leaves: (() => void) | null;
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const [motion] = useState(() => new Motion(0));
  const view = useRef<HostInstance>(null);
  const last = useRef<number>(null);
  useLayoutEffect(() => {
    const tall = view.current ? elementOf(view.current).offsetHeight : 0;
    if (leaves) return motion.to(tall, paces.keyboard, leaves);
    motion.set(last.current === null ? tall : motion.value + under - last.current);
    last.current = under;
    motion.to(0, paces.keyboard);
  }, [motion, under, leaves]);
  return (
    <MovedView ref={view} motion={motion} look={lifted} inert={leaves !== null} style={style}>
      {children}
    </MovedView>
  );
}
