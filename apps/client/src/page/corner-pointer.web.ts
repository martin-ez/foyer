import { type RefObject, useEffect, useRef } from "react";
import type { HostInstance } from "react-native";
import { whenStill } from "../design/stillness";
import type { CornerViews } from "./corner-pointer";

export type { CornerViews } from "./corner-pointer";

/** Whether this screen is used by touch first, such as a phone's or an iPad's, with no pointer to
 *  come near a page's corner. */
export function touchFirst(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches === true;
}

/** Whether the element `target` took the focus from the keyboard, rather than from a click or a
 *  tap, as the browser decides whether to ring it. */
export function focusedByKeyboard(target: unknown): boolean {
  return target instanceof Element && target.matches(":focus-visible");
}

/** Gives the keyboard's focus to the paper chosen in `switcher`, as the button it was on goes. */
export function focusChosen(switcher: RefObject<HostInstance | null>): void {
  const element = switcher.current as unknown as Element | null;
  element?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
}

/** Tells `onPointed` whether a pointer or the Pencil hovering is within `reach` of the page's
 *  corner, or of the switcher while it's `open`, and whether it's over the button, each time that
 *  changes. A finger points at nothing. */
export function useCornerPointer(
  views: CornerViews,
  open: boolean,
  reach: number,
  onPointed: (near: boolean, over: boolean) => void,
): void {
  const latest = useRef({ views, open, reach, onPointed });
  latest.current = { views, open, reach, onPointed };
  useEffect(() => {
    followPointer();
    let told = { near: false, over: false };
    let last: { x: number; y: number } | null = null;
    let frame: number | null = null;
    const settled = whenStill(() => {
      last = pointer;
      if (last && frame === null) frame = requestAnimationFrame(judge);
    });
    const tell = (near: boolean, over: boolean) => {
      if (near === told.near && over === told.over) return;
      told = { near, over };
      latest.current.onPointed(near, over);
    };
    const judge = () => {
      frame = null;
      const at = last;
      const { views, open, reach } = latest.current;
      const corner = boxOf(views.corner);
      if (!at || !corner) return;
      const switcher = open ? boxOf(views.switcher) : null;
      const near = switcher
        ? distanceTo(at, switcher) <= reach
        : Math.hypot(at.x - corner.right, at.y - corner.top) <= reach;
      const button = boxOf(views.button);
      tell(near, button !== null && distanceTo(at, button) === 0);
    };
    const moved = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      last = { x: event.clientX, y: event.clientY };
      if (frame === null) frame = requestAnimationFrame(judge);
    };
    const left = () => {
      last = null;
      tell(false, false);
    };
    const page = document.documentElement;
    document.addEventListener("pointermove", moved, { passive: true });
    page.addEventListener("pointerleave", left);
    return () => {
      settled();
      if (frame !== null) cancelAnimationFrame(frame);
      document.removeEventListener("pointermove", moved);
      page.removeEventListener("pointerleave", left);
    };
  }, []);
}

let pointer: { x: number; y: number } | null = null;
let following = false;

function followPointer() {
  if (following) return;
  following = true;
  const follow = (event: PointerEvent) => {
    if (event.pointerType !== "touch") pointer = { x: event.clientX, y: event.clientY };
  };
  document.addEventListener("pointermove", follow, { passive: true, capture: true });
  document.documentElement.addEventListener("pointerleave", () => {
    pointer = null;
  });
}

function boxOf(view: RefObject<HostInstance | null>): DOMRect | null {
  const element = view.current as unknown as HTMLElement | null;
  return element?.getBoundingClientRect() ?? null;
}

function distanceTo(at: { x: number; y: number }, box: DOMRect): number {
  const x = Math.max(box.left - at.x, 0, at.x - box.right);
  const y = Math.max(box.top - at.y, 0, at.y - box.bottom);
  return Math.hypot(x, y);
}
