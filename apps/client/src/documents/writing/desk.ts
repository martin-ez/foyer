import { useSyncExternalStore } from "react";
import { isKeyboardShown } from "../design/keyboard";

type Works = { mouse: boolean; keys: boolean };

const notKeys = ["Unidentified", "Process", "Dead"];
const listeners = new Set<() => void>();
let works: Works | null = null;

/** Whether someone points with a mouse or a trackpad, rather than a finger. It's what they pointed
 *  with last, or what the device has until then. */
export function usesMouse(): boolean {
  return now().mouse;
}

/** Whether someone works as at a desk, with a mouse or with a keyboard of its own, so that nothing
 *  comes over the bottom of the screen as they type. */
export function useAtDesk(): boolean {
  return useSyncExternalStore(follow, () => now().mouse || now().keys);
}

function follow(changed: () => void): () => void {
  now();
  listeners.add(changed);
  return () => listeners.delete(changed);
}

function now(): Works {
  if (works) return works;
  const mouse = matchMedia("(hover: hover) and (pointer: fine)").matches;
  works = { mouse, keys: false };
  const pointed = ({ pointerType }: PointerEvent) => note({ mouse: pointerType === "mouse" });
  const moved = ({ pointerType }: PointerEvent) => {
    if (pointerType === "mouse") note({ mouse: true });
  };
  const pressed = ({ key, keyCode }: KeyboardEvent) => {
    if (keyCode === 229 || notKeys.includes(key)) return;
    note({ keys: !isKeyboardShown() });
  };
  window.addEventListener("pointerdown", pointed, true);
  window.addEventListener("pointermove", moved, { capture: true, passive: true });
  window.addEventListener("keydown", pressed, true);
  window.visualViewport?.addEventListener("resize", () => {
    if (isKeyboardShown()) note({ keys: false });
  });
  return works;
}

function note(change: Partial<Works>) {
  const before = now();
  const next = { ...before, ...change };
  if (next.mouse === before.mouse && next.keys === before.keys) return;
  works = next;
  for (const changed of listeners) changed();
}
