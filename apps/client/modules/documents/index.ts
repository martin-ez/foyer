import { requireNativeModule, requireNativeView } from "expo";
import type { ComponentType } from "react";
import type { StyleProp, ViewStyle } from "react-native";

/** A move of the view `view`, by its tag: where it lies and how it's scaled and turned in each
 *  frame, five numbers a frame, and how much it shows, for `duration` milliseconds. */
export type MoveStart = {
  key: string;
  view: number;
  duration: number;
  places: number[];
  shows: number[];
  /** Whether it's scaled from its top-left corner, in place of its middle. */
  fromCorner: boolean;
};

const native = requireNativeModule<{
  move(starts: MoveStart[], stops: string[]): void;
  sendPointers(view: number): void;
  widthOfWords(words: string, family: string, size: number, weight: number): number;
  keepPicture(key: string, width: number, height: number, pixels: Uint8Array): void;
  forgetPicture(key: string): void;
}>("FoyerDocuments");

/** Starts moves off the main thread, each at the same moment, and stops those with the keys `stops`,
 *  which stay as they ended until then. */
export function moveViews(starts: MoveStart[], stops: string[]): void {
  native.move(starts, stops);
}

/** Has touches on the screen the view `view` is on sent as pointers too, as a browser sends them.
 *  React Native has to show the view first, which it does after the task that made it. */
export function sendPointers(view: number): void {
  native.sendPointers(view);
}

/** How wide `words` are on one line, in a font the app has loaded. */
export function widthOfWords(words: string, family: string, size: number, weight: number): number {
  return native.widthOfWords(words, family, size, weight);
}

/** Keeps a picture under `key` for `PictureView` to show, from its pixels: red, green, blue and how
 *  much each shows. */
export function keepPicture(key: string, width: number, height: number, pixels: Uint8Array): void {
  native.keepPicture(key, width, height, pixels);
}

/** Lets go of the picture kept under `key`. */
export function forgetPicture(key: string): void {
  native.forgetPicture(key);
}

/** Shows the picture kept under the key `picture`, stretched over the whole view. */
export const PictureView: ComponentType<{
  picture: string | null;
  style?: StyleProp<ViewStyle>;
}> = requireNativeView("FoyerDocuments");
