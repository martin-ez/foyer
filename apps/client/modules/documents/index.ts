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

/** A photo someone picked, which the iPad keeps under `key` until it's made a picture. */
export type PickedPhoto = { key: string; name: string };

/** The most a picture's file may be: pixels on its longest side, and bytes. */
type PictureLimit = { readonly side: number; readonly bytes: number };

/** How a photo is made a picture: the most its two files may be, the JPEG qualities to try, best
 *  first, and the colour behind one that's see-through. */
export type PictureOptions = {
  picture: PictureLimit;
  thumbnail: PictureLimit;
  qualities: readonly number[];
  behind: string;
};

/** The two JPEGs of a photo, and its size in pixels. */
export type MadePicture = {
  picture: Uint8Array;
  thumbnail: Uint8Array;
  width: number;
  height: number;
};

/** How words are set: in which font, how large, and how much further apart than usual their letters
 *  are. */
export type WordsSet = { family: string; size: number; weight: number; spacing: number };

/** A copy of the view `of` for the `CopyView` `into`, both by their tags, with its top-left corner
 *  at `left` and `top`: only what of it lies between `from` and `to` shows, without the views in
 *  `without`, and with a `line` along the first or the last of that. */
export type ViewCopy = {
  into: number;
  of: number;
  left: number;
  top: number;
  from: number;
  to: number;
  without: number[];
  line: { colour: string; isFirst: boolean } | null;
};

const native = requireNativeModule<{
  move(starts: MoveStart[], stops: string[]): void;
  copyViews(copies: (ViewCopy | Pick<ViewCopy, "into">)[]): void;
  holdScreen(view: number): void;
  showScreen(): void;
  sendPointers(view: number): void;
  holdTouches(hold: boolean): void;
  widthOfWords(words: string, family: string, size: number, weight: number): number;
  widthsOfLines(words: string, set: WordsSet, within: number): number[];
  keepPicture(key: string, width: number, height: number, pixels: Uint8Array): void;
  forgetPicture(key: string): void;
  pickPhotos(): Promise<PickedPhoto[]>;
  makePicture(key: string, options: PictureOptions): Promise<MadePicture | null>;
}>("FoyerDocuments");

/** Starts moves off the main thread, each at the same moment, and stops those with the keys `stops`,
 *  which stay as they ended until then. */
export function moveViews(starts: MoveStart[], stops: string[]): void {
  native.move(starts, stops);
}

/** Shows copies of views as they are now, or nothing in those that say of no view. */
export function copyViews(copies: (ViewCopy | Pick<ViewCopy, "into">)[]): void {
  native.copyViews(copies);
}

/** Keeps the window the view `view` is in looking as it does, whatever changes in it. */
export function holdScreen(view: number): void {
  native.holdScreen(view);
}

/** Shows what's in the window as it is again. */
export function showScreen(): void {
  native.showScreen();
}

/** Has touches on the screen the view `view` is on sent as pointers too, as a browser sends them.
 *  React Native has to show the view first, which it does after the task that made it. */
export function sendPointers(view: number): void {
  native.sendPointers(view);
}

/** Takes the touches on the screen from what they pressed and what they'd scroll, which take the next
 *  ones once `hold` is false. They're still sent as pointers. */
export function holdTouches(hold: boolean): void {
  native.holdTouches(hold);
}

/** How wide `words` are on one line, in a font the app has loaded. */
export function widthOfWords(words: string, family: string, size: number, weight: number): number {
  return native.widthOfWords(words, family, size, weight);
}

/** How wide each line of `words` is in a view as wide as `within`, in a font the app has loaded. */
export function widthsOfLines(words: string, set: WordsSet, within: number): number[] {
  return native.widthsOfLines(words, set, within);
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

/** Lets someone pick photos with the iPad's own picker, and gives those they picked, or none. */
export function pickPhotos(): Promise<PickedPhoto[]> {
  return native.pickPhotos();
}

/** Makes the photo picked under `key` a picture, upright and with nothing but its pixels, or gives
 *  null when it can't be read or made small enough. */
export function makePicture(key: string, options: PictureOptions): Promise<MadePicture | null> {
  return native.makePicture(key, options);
}

/** Shows the picture kept under the key `picture`, stretched over the whole view. */
export const PictureView: ComponentType<{
  picture: string | null;
  style?: StyleProp<ViewStyle>;
}> = requireNativeView("FoyerDocuments", "PictureView");

/** Shows the copy of another view that `copyViews` put in it last. */
export const CopyView: ComponentType<{ style?: StyleProp<ViewStyle> }> = requireNativeView(
  "FoyerDocuments",
  "CopyView",
);

/** Lies over the whole window and calls `onRoom` with how much of its top to keep clear of the
 *  controls iPadOS lays over it, at first and whenever that changes. */
export const WindowControlsView: ComponentType<{
  onRoom: (event: { nativeEvent: { top: number } }) => void;
  style?: StyleProp<ViewStyle>;
}> = requireNativeView("FoyerDocuments", "WindowControlsView");
