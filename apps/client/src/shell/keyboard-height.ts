import { useEffect, useState } from "react";
import { Dimensions, Keyboard, type KeyboardEvent, LayoutAnimation } from "react-native";
import { shownOfWindow } from "./window-shown";

/** How far the keyboard reaches up over the foot of the window, in points: 0 while it's hidden or
 *  floats elsewhere. What's laid out from it moves with the keyboard as it comes and goes. */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const follow = (to: number, event: KeyboardEvent) => {
      if (event.duration > 0) {
        LayoutAnimation.configureNext({
          duration: event.duration,
          update: { duration: event.duration, type: LayoutAnimation.Types.keyboard },
        });
      }
      setHeight(to);
    };
    const changing = Keyboard.addListener("keyboardWillChangeFrame", (event) =>
      follow(Math.max(0, Dimensions.get("window").height - event.endCoordinates.screenY), event),
    );
    const hiding = Keyboard.addListener("keyboardWillHide", (event) => follow(0, event));
    return () => {
      changing.remove();
      hiding.remove();
    };
  }, []);
  return height;
}

/** How tall the window is, and how far the keyboard reaches up over its foot, now, in points. */
export function keyboardNow(): { window: number; keyboard: number } {
  const window = Dimensions.get("window").height;
  return { window, keyboard: Math.max(0, window - shownOfWindow().bottom) };
}
