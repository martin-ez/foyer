import type { NativeTouchEvent } from "react-native";
import type { Place } from "./zoom";

/** Calls `moved` with where all the fingers on `stage` are whenever one of several moves, until what it
 *  gives is called. React Native sends the moves of two fingers on a view as one pointer's, the last
 *  one's. */
export function followTogether(stage: HTMLElement, moved: (at: Place[]) => void): () => void {
  const touched = (event: Event) => {
    const { touches } = (event as unknown as { nativeEvent: NativeTouchEvent }).nativeEvent;
    if (touches.length < 2) return;
    moved(touches.map(({ pageX, pageY }) => ({ clientX: pageX, clientY: pageY })));
  };
  stage.addEventListener("touchmove", touched);
  return () => stage.removeEventListener("touchmove", touched);
}
