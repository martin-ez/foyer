import { createContext, type Ref, use, useCallback, useState } from "react";
import {
  Platform,
  ScrollView,
  type ScrollViewInstance,
  type ScrollViewProps,
  StyleSheet,
  View,
} from "react-native";
import { edgeReach, listScrolled, type Shown, towardsEdge } from "../design/edge-scroll";
import { measureNow } from "../design/measure-now";
import { useKeyboardHeight } from "./keyboard-height";
import { shownOfWindow } from "./window-shown";

type PointInWindow = { x: number; y: number };

/** Something dragged in a list that scrolls by itself while the finger nears its top or foot. */
export type ScrollingDrag = {
  /** How far the list has scrolled since the drag began, in points, more as it scrolls down. */
  scrolled(): number;
  /** Hears the finger is `at` this point: the list scrolls while it's near the top or the foot of
   *  the part of the list that shows, above a keyboard, and above `covered`, the top of what lies
   *  over the list's foot, such as the spaces' tray, where the finger doesn't scroll it. */
  follow(at: PointInWindow, covered?: number | null): void;
  /** Stops scrolling, as the drag ends. */
  end(): void;
};

/** Lets something dragged in a list scroll it: `scrolled` hears each time it scrolls, so the drag
 *  can follow the finger that holds still over the list as it moves. `shows` hears where the list
 *  lies in the window, in its points. */
export type DragScroll = {
  start(scrolled: () => void): ScrollingDrag;
  shows(then: (box: Shown) => void): void;
};

const DragScrollContext = createContext<DragScroll | null>(null);

/** Lets what's dragged in the `DragScrollView` around it scroll it, or null outside one. */
export function useDragScroll(): DragScroll | null {
  return use(DragScrollContext);
}

/** A scroll view that scrolls by itself while something dragged in it through `useDragScroll`
 *  nears its top or foot, with room to scroll its end above the keyboard, and while something's
 *  dragged, clear of where it scrolls above what covers its foot, until it's scrolled back. */
export function DragScrollView({
  ref,
  onScroll,
  onLayout,
  onContentSizeChange,
  scrollEventThrottle = 16,
  children,
  ...props
}: ScrollViewProps & { ref?: Ref<ScrollViewInstance> }) {
  const [dragRoom, setDragRoom] = useState(0);
  const [list] = useState(() => new ScrolledList(setDragRoom));
  const keyboard = useKeyboardHeight();
  const insetsItself = props.automaticallyAdjustKeyboardInsets === true && Platform.OS !== "web";
  const room = Math.max(
    insetsItself ? 0 : keyboard,
    dragRoom - bottomPaddingOf(props.contentContainerStyle),
  );
  list.room = room;
  const shown = useCallback(
    (view: ScrollViewInstance | null) => {
      list.view = view;
      const cleanUp = typeof ref === "function" ? ref(view) : undefined;
      if (ref && typeof ref !== "function") ref.current = view;
      return () => {
        list.view = null;
        if (typeof cleanUp === "function") cleanUp();
        else if (typeof ref === "function") ref(null);
        else if (ref) ref.current = null;
      };
    },
    [list, ref],
  );
  return (
    <DragScrollContext value={list}>
      <ScrollView
        {...props}
        ref={shown}
        scrollEventThrottle={scrollEventThrottle}
        onScroll={(event) => {
          list.scrolledTo(
            event.nativeEvent.contentOffset.y,
            event.nativeEvent.contentInset?.bottom,
          );
          onScroll?.(event);
        }}
        onLayout={(event) => {
          list.height = event.nativeEvent.layout.height;
          onLayout?.(event);
        }}
        onContentSizeChange={(width, height) => {
          list.contentIs(height);
          onContentSizeChange?.(width, height);
        }}
      >
        {children}
        {room > 0 ? <View style={{ height: room }} /> : null}
      </ScrollView>
    </DragScrollContext>
  );
}

function bottomPaddingOf(style: ScrollViewProps["contentContainerStyle"]): number {
  const { paddingBottom, paddingVertical, padding } = StyleSheet.flatten(style) ?? {};
  const foot = paddingBottom ?? paddingVertical ?? padding;
  return typeof foot === "number" ? foot : 0;
}

class ScrolledList implements DragScroll {
  view: ScrollViewInstance | null = null;
  height = 0;
  room = 0;
  #content = 0;
  #offset = 0;
  #inset = 0;
  #dragRoom = 0;
  readonly #roomFor: (points: number) => void;
  #drags = new Set<() => void>();

  constructor(roomFor: (points: number) => void) {
    this.#roomFor = roomFor;
  }

  scrolledTo(offset: number, inset = 0) {
    this.#inset = inset;
    if (this.#drags.size > 0) return;
    this.#offset = offset;
    const roomShows = offset + this.height > this.#content - this.room + 1;
    if (this.#dragRoom > 0 && !roomShows) this.#roomForDrag(0);
  }

  contentIs(height: number) {
    this.#content = height;
    for (const go of this.#drags) go();
  }

  #roomForDrag(points: number) {
    this.#dragRoom = points;
    this.#roomFor(points);
  }

  shows(then: (box: Shown) => void) {
    if (!this.view) {
      then({ top: Number.NEGATIVE_INFINITY, bottom: Number.POSITIVE_INFINITY });
      return;
    }
    measureNow(this.view, (top, height) => then({ top, bottom: top + height }));
  }

  start(scrolled: () => void): ScrollingDrag {
    const from = this.#offset;
    let box: Shown | null = null;
    let finger: { y: number; covered: number } | null = null;
    let frame: number | null = null;
    let last = 0;
    let ended = false;
    const shown = (): Shown | null => {
      if (!box || !finger) return null;
      const window = shownOfWindow();
      return {
        top: Math.max(box.top, window.top),
        bottom: Math.min(box.bottom, window.bottom, finger.covered),
      };
    };
    const stop = () => {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
    };
    const step = (time: number) => {
      frame = null;
      const part = shown();
      if (!part || !finger || !this.view) return;
      const most = this.#content + this.#inset - this.height;
      const next = listScrolled({
        at: finger.y,
        shown: part,
        scrolled: this.#offset,
        most,
        elapsed: Math.max(0, time - last),
      });
      last = time;
      const towards = towardsEdge(finger.y, part);
      if (towards < 0 ? next > 0 : towards > 0 && next < most) {
        frame = requestAnimationFrame(step);
      }
      if (next === this.#offset) return;
      this.#offset = next;
      this.view.scrollTo({ y: next, animated: false });
      scrolled();
    };
    const go = () => {
      const part = shown();
      if (frame !== null || !part || !finger || towardsEdge(finger.y, part) === 0) return;
      last = performance.now();
      frame = requestAnimationFrame(step);
    };
    this.#drags.add(go);
    this.view?.measureInWindow((_left, top, _width, height) => {
      box = { top, bottom: top + height };
      go();
    });
    return {
      scrolled: () => this.#offset - from,
      follow: (at, covered) => {
        if (ended) return;
        const cover = covered ?? Number.POSITIVE_INFINITY;
        if (at.y >= cover) {
          finger = null;
          stop();
          return;
        }
        finger = { y: at.y, covered: cover };
        const part = shown();
        const room = box && part ? Math.ceil(box.bottom - part.bottom + edgeReach(part)) : 0;
        if (room > this.#dragRoom) this.#roomForDrag(room);
        go();
      },
      end: () => {
        if (ended) return;
        ended = true;
        finger = null;
        stop();
        this.#drags.delete(go);
      },
    };
  }
}
