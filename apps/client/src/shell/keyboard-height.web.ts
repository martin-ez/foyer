import { useEffect, useState } from "react";

/** How far a phone's keyboard reaches up over the foot of the window, in points: the part of the
 *  window the browser's visual viewport leaves below it, which is 0 without an on-screen keyboard. */
export function useKeyboardHeight(): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const measure = () => setHeight(keyboardNow().keyboard);
    viewport.addEventListener("resize", measure);
    viewport.addEventListener("scroll", measure);
    return () => {
      viewport.removeEventListener("resize", measure);
      viewport.removeEventListener("scroll", measure);
    };
  }, []);
  return height;
}

/** How tall the window is, and how far a phone's keyboard reaches up over its foot, now, in points. */
export function keyboardNow(): { window: number; keyboard: number } {
  const viewport = window.visualViewport;
  const keyboard = viewport
    ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
    : 0;
  return { window: window.innerHeight, keyboard };
}
