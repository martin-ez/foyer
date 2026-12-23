import { useSyncExternalStore } from "react";
import { isKeyboardShown } from "../design/keyboard";

type Works = { mouse: boolean; atDesk: boolean };

const notKeys = ["Unidentified", "Process", "Dead"];
const listeners = new Set<() => void>();
let works: Works | null = null;

/** Whether someone points with a mouse or a trackpad, rather than a finger. It's what they pointed
 *  with last, or what the device has until then. */
export function usesMouse(): boolean {
  return now().mouse;
}

/** Whether someone works as at a desk, with a mouse or with a keyboard of its own, so that nothing
 *  comes over the bottom of the screen as they type. It's so until a keyboard does. */
export function useAtDesk(): boolean {
  return useSyncExternalStore(follow, () => now().atDesk);
}

function follow(changed: () => void): () => void {
  now();
  listeners.add(changed);
  return () => listeners.delete(changed);
}

function now(): Works {
  if (works) return works;
  const mouse = matchMedia("(hover: hover) and (pointer: fine)").matches;
  works = { mouse, atDesk: mouse };
  const pointed = ({ pointerType }: PointerEvent) => {
    note(pointerType === "mouse" ? { mouse: true, atDesk: true } : { mouse: false });
  };
  const moved = (event: PointerEvent) => event.pointerType === "mouse" && pointed(event);
  const pressed = ({ key, keyCode }: KeyboardEvent) => {
    if (keyCode === 229 || notKeys.includes(key)) return;
    note({ atDesk: !isKeyboardShown() });
  };
  window.addEventListener("pointerdown", pointed, true);
  window.addEventListener("pointermove", moved, { capture: true, passive: true });
  window.addEventListener("keydown", pressed, true);
  window.visualViewport?.addEventListener("resize", () => {
    if (isKeyboardShown()) note({ atDesk: false });
  });
  return works;
}

function note(change: Partial<Works>) {
  const before = now();
  const next = { ...before, ...change };
  if (next.mouse === before.mouse && next.atDesk === before.atDesk) return;
  works = next;
  for (const changed of listeners) changed();
}
