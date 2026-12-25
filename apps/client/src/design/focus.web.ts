import { type RefObject, useLayoutEffect } from "react";
import type { HostInstance, TextInputInstance } from "react-native";
import { elementOf } from "./moved-view";

const waysBack = new Map<HTMLElement, readonly HTMLElement[]>();

let lastWayBack: readonly HTMLElement[] = [];

/** Puts the focus on `view` while `on`, as something that opens over the page does. Once it closes,
 *  and if it `givesBack`, the focus goes back to what had it, or if that has gone, such as a choice
 *  in a menu, to what had it before that. It stays with anything else that has taken it by then. */
export function useFocusWhile(view: RefObject<HostInstance | null>, on = true, givesBack = true) {
  useLayoutEffect(() => {
    if (!on || !view.current) return;
    const element = elementOf(view.current);
    const before = givesBack ? wayBack() : [];
    waysBack.set(element, before);
    element.focus({ preventScroll: true });
    const isLeft = () => {
      const at = document.activeElement;
      return !at || at === document.body || element.contains(at);
    };
    return () => {
      const wasLeft = isLeft();
      waysBack.delete(element);
      lastWayBack = before;
      queueMicrotask(() => {
        lastWayBack = [];
        if (wasLeft && isLeft()) before.find(takesFocus);
      });
    };
  }, [view, on, givesBack]);
}

function wayBack(): HTMLElement[] {
  const at = document.activeElement;
  if (!(at instanceof HTMLElement) || at === document.body) return [...lastWayBack];
  const around = [...waysBack].findLast(([view]) => view.contains(at));
  return [at, ...(around?.[1] ?? []), ...lastWayBack];
}

function takesFocus(element: HTMLElement): boolean {
  element.focus({ preventScroll: true });
  return document.activeElement === element;
}

/** Whether what has the focus is `view` or inside it. */
export function hasFocusIn(view: HTMLElement | null): boolean {
  return view?.contains(document.activeElement) ?? false;
}

/** Puts the focus on `view`, without scrolling to it. */
export function focusOn(view: HTMLElement | null | undefined): void {
  view?.focus({ preventScroll: true });
}

/** Puts the caret in `field`, without scrolling to it, with all its words chosen. */
export function typeIn(field: TextInputInstance): void {
  const input = field as unknown as HTMLInputElement;
  input.focus({ preventScroll: true });
  input.select();
}
