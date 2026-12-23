import { useSyncExternalStore } from "react";

const leastKeyboard = 120;

let last = 0;

/** How much of the window's bottom the keyboard on the screen covers, in points: 0 without one. */
export function useKeyboardHeight(): number {
  return useSyncExternalStore(follow, look);
}

/** How tall the keyboard on the screen was the last time it was there, or 0 if it never was. */
export function lastKeyboardHeight(): number {
  return last;
}

/** Whether there's a keyboard on the screen now. */
export function isKeyboardShown(): boolean {
  return look() > 0;
}

function follow(changed: () => void): () => void {
  const view = window.visualViewport;
  view?.addEventListener("resize", changed);
  view?.addEventListener("scroll", changed);
  return () => {
    view?.removeEventListener("resize", changed);
    view?.removeEventListener("scroll", changed);
  };
}

function look(): number {
  const view = window.visualViewport;
  if (!view || view.scale > 1.01) return 0;
  const height = Math.round(window.innerHeight - view.height - view.offsetTop);
  if (height < leastKeyboard) return 0;
  last = Math.round(window.innerHeight - view.height);
  return height;
}
