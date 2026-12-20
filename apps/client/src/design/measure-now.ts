import type { HostInstance } from "react-native";

/** Hears in `then` how far down the window `view` starts and how tall it's laid out, in points,
 *  untouched by what moves it: on the iPad, once the app has measured it. */
export function measureNow(view: HostInstance, then: (top: number, height: number) => void): void {
  view.measure((_left, _top, _width, height, _pageLeft, pageTop) => then(pageTop, height));
}
