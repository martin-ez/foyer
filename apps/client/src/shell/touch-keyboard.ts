import { useKeyboardHeight } from "./keyboard-height";

/** How far a touch keyboard reaches up over the foot of the window, in points, or 0 while there's
 *  none: hidden, floating, or a hardware keyboard, whose bar of shortcuts at the foot of an iPad's
 *  window is lower than any touch keyboard. */
export function useTouchKeyboard(): number {
  const height = useKeyboardHeight();
  return height >= touchKeyboardFrom ? height : 0;
}

const touchKeyboardFrom = 120;
