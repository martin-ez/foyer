import { type ReactNode, type Ref, useLayoutEffect, useRef } from "react";
import type { HostInstance, StyleProp, ViewStyle } from "react-native";
import { Motion } from "./motion";
import type { MovedLook } from "./moved-look";
import { MovedView } from "./moved-view";
import type { Pace } from "./tokens";

/** A view that moves as `look` says as it comes, from 0 to 1 at `pace`, and moves back once it's
 *  `leaving`, calling `left` when it's gone. What leaves takes no touches and no focus. */
export function Entering({
  look,
  pace,
  leaving = false,
  left,
  style,
  children,
  ref,
}: {
  look: MovedLook;
  pace: Pace;
  leaving?: boolean;
  left?: () => void;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
  ref?: Ref<HostInstance>;
}) {
  const kept = useRef<Motion>(null);
  kept.current ??= new Motion(0);
  const motion = kept.current;
  const latest = useRef(left);
  latest.current = left;
  useLayoutEffect(() => {
    if (leaving) motion.to(0, pace, () => latest.current?.());
    else motion.to(1, pace);
  }, [motion, pace, leaving]);
  return (
    <MovedView ref={ref} motion={motion} look={look} inert={leaving} style={style}>
      {children}
    </MovedView>
  );
}
