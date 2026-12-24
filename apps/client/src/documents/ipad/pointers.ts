import type { ViewProps } from "react-native";
import type { PointerFollower } from "../frame/finger";

const followers = new Set<PointerFollower>();
let under: Element | null = null;

/** Tells `follower` of every pointer on the screen, until what it gives is called. */
export function addPointerFollower(follower: PointerFollower): () => void {
  followers.add(follower);
  return () => followers.delete(follower);
}

/** What was under the last pointer that came down or moved. */
export function underPointer(): Element | null {
  return under;
}

const noteUnder = (event: unknown) => {
  under = (event as PointerEvent).target as Element | null;
};

const moved = (event: unknown) => {
  noteUnder(event);
  for (const follower of [...followers]) follower.moved(event as PointerEvent);
};

const ended = (event: unknown) => {
  for (const follower of [...followers]) follower.ended(event as PointerEvent);
};

/** Props for the view around the whole app, which hears of every pointer. React Native only sends
 *  them to a page that has a view with these. */
export const hearsPointers: ViewProps = {
  onPointerDown: noteUnder,
  onPointerMove: moved,
  onPointerUp: ended,
  onPointerCancel: ended,
};

const fields = ["button", "clientX", "clientY", "isPrimary", "pointerId", "pointerType"] as const;

type OfPointer = { nativeEvent?: Record<string, unknown> };

/** Gives a pointer's events the fields a browser's have, which React Native keeps on another object
 *  inside them. */
export function completePointerEvents(): void {
  for (const field of fields) {
    Object.defineProperty(Event.prototype, field, {
      configurable: true,
      get(this: OfPointer) {
        return this.nativeEvent?.[field];
      },
    });
  }
}
