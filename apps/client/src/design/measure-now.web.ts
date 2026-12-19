import type { HostInstance } from "react-native";

/** Hears in `then` how far down the window `view` starts and how tall it's laid out, in points,
 *  untouched by what moves it: at once on the web, before the browser paints. */
export function measureNow(view: HostInstance, then: (top: number, height: number) => void): void {
  const node = view as unknown as HTMLElement;
  then(node.getBoundingClientRect().top, node.offsetHeight);
}
