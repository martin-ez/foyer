import { useEffect, useMemo, useRef } from "react";
import type { ScrollViewProps } from "react-native";
import { useFingerOn } from "../design/finger-on";
import { pressTakes } from "./finger";
import { followPointers } from "./page-pointers";

/** Props for a list that has to stay as it is while a finger or the mouse is on it, and until what
 *  they pressed hears of it: they hold the page as moving. */
export function useHeldStill(): ScrollViewProps {
  const finger = useFingerOn();
  const lifting = useRef<ReturnType<typeof setTimeout>>(undefined);
  const held = useMemo(() => {
    const landed = () => {
      clearTimeout(lifting.current);
      finger.landed();
    };
    const lifted = () => {
      clearTimeout(lifting.current);
      lifting.current = setTimeout(finger.lifted, pressTakes);
    };
    return {
      onPointerDown: landed,
      onTouchEnd: lifted,
      onTouchCancel: lifted,
      onScrollBeginDrag: landed,
      onScrollEndDrag: lifted,
    };
  }, [finger]);
  useEffect(() => {
    const stop = followPointers({
      moved: () => {},
      ended: ({ pointerType }) => pointerType !== "touch" && held.onTouchEnd(),
    });
    return () => {
      stop();
      clearTimeout(lifting.current);
    };
  }, [held]);
  return held;
}
