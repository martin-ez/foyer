import { requireNativeModule, requireNativeView } from "expo";
import type { ComponentType, ReactNode, Ref } from "react";
import type { StyleProp, ViewProps, ViewStyle } from "react-native";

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

/** How words are set, as React Native sets those of the app: `spacing` is how much further apart its
 *  letters are than usual. */
export type Letters = {
  family: string;
  size: number;
  weight: number;
  line: number;
  spacing: number;
};

/** A photo someone picked, which the iPad keeps under `key` until it's made a picture. */
export type PickedPhoto = { key: string; name: string };

type PictureLimit = { readonly side: number; readonly bytes: number };

/** How a photo is made a picture: the most pixels on a side and bytes its two files may have, the
 *  JPEG qualities to try, best first, and the colour behind one that's see-through. */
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

/** What the iPad paints with, for as long as the app runs: the text of its shaders, how much of a
 *  painting has soaked in at each 60th of a second, and how many milliseconds one that comes late
 *  takes to appear. */
export type StudioOptions = { shaders: string; soaking: number[]; appearing: number };

/** A painting for the iPad's GPU: its size in pixels, with `density` of them to a point, how many
 *  the tile of the paper has each way, and the numbers its shaders are told of all of it and of each
 *  coat. Paintings with the same `key` look the same, and those with the same `place` are only mixed
 *  another way. */
export type PaintingToShow = {
  key: string;
  place: string;
  shuffle: number;
  width: number;
  height: number;
  density: number;
  tile: number;
  values: number[];
  coats: number[];
};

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
  placeInWords(words: string, letters: Letters, width: number, x: number, y: number): number;
  caretInWords(words: string, letters: Letters, width: number, place: number): number[];
  letRowsTakeTouches(take: boolean): void;
  widthsOfLines(words: string, set: WordsSet, within: number): number[];
  openStudio(options: StudioOptions, noise: Uint8Array): void;
  preparePainting(painting: PaintingToShow): void;
  drawGrain(isDark: boolean, side: number, density: number): Promise<boolean>;
  timePaintings(painting: PaintingToShow, times: number): Promise<number[][]>;
  openedBySkia(): Promise<void>;
  whenOpened(): Promise<number>;
  watchMain(): Promise<void>;
  mainWas(): Promise<number[]>;
  pickPhotos(): Promise<PickedPhoto[]>;
  makePicture(key: string, options: PictureOptions): Promise<MadePicture | "inCloud" | null>;
  addListener(event: "onNetworks", told: (networks: { isOnline: boolean }) => void): void;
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

/** How many characters of `words` come before a point, when they're drawn `width` wide. */
export function placeInWords(
  words: string,
  letters: Letters,
  width: number,
  { x, y }: { x: number; y: number },
): number {
  return native.placeInWords(words, letters, width, x, y);
}

/** Where the caret is before the character at `place` of `words`, when they're drawn `width` wide,
 *  and how tall its line is. */
export function caretInWords(
  words: string,
  letters: Letters,
  width: number,
  place: number,
): { x: number; y: number; height: number } {
  const [x = 0, y = 0, height = 0] = native.caretInWords(words, letters, width, place);
  return { x, y, height };
}

/** Lets the fields of rows take touches, as those of titles always do, or no longer. */
export function letRowsTakeTouches(take: boolean): void {
  native.letRowsTakeTouches(take);
}

/** How wide each line of `words` is in a view as wide as `within`, in a font the app has loaded. */
export function widthsOfLines(words: string, set: WordsSet, within: number): number[] {
  return native.widthsOfLines(words, set, within);
}

/** Has the iPad get ready to paint, which takes it a moment. `noise` is the random numbers the paint's
 *  noise comes from, four bytes for each place in a square. */
export function openStudio(options: StudioOptions, noise: Uint8Array): void {
  native.openStudio(options, noise);
}

/** Paints `painting` before a `PaintedView` shows it, if there's room to keep it. */
export function preparePainting(painting: PaintingToShow): void {
  native.preparePainting(painting);
}

/** Draws the grain of the paper in every `GrainView`, `side` pixels each way with `density` of them
 *  to a point, over and over. Says whether that's what they show, or something asked for since. */
export function drawGrain(isDark: boolean, side: number, density: number): Promise<boolean> {
  return native.drawGrain(isDark, side, density);
}

/** For a trial alone: how many milliseconds each of `times` paintings takes from when it's asked
 *  for until it's painted, and how many of them on the GPU. */
export async function timePaintings(painting: PaintingToShow, times: number) {
  const [whole = [], gpu = []] = await native.timePaintings(painting, times);
  return { whole, gpu };
}

/** For a trial alone: says that Skia has shown a painting. */
export function openedBySkia(): Promise<void> {
  return native.openedBySkia();
}

/** For a trial alone: how many milliseconds after the app started it showed its first painting. */
export function whenOpened(): Promise<number> {
  return native.whenOpened();
}

/** For a trial alone: watches the main thread until `mainWas` says how it went. */
export function watchMain(): Promise<void> {
  return native.watchMain();
}

/** For a trial alone: the longest the main thread was held at once and in all, in milliseconds,
 *  how long it was watched, how many frames the screen drew, and how many paintings Swift showed. */
export async function mainWas() {
  const [longest = 0, held = 0, watched = 0, frames = 0, shown = 0] = await native.mainWas();
  return { longest, held, watched, frames, shown };
}

/** Lets someone pick photos with the iPad's own picker, and gives those they picked, or none. */
export function pickPhotos(): Promise<PickedPhoto[]> {
  return native.pickPhotos();
}

/** Makes the photo picked under `key` a picture, upright and with nothing but its pixels. Gives
 *  "inCloud" when the iPad couldn't download it from iCloud, which it can take minutes to say, or
 *  null when it isn't a picture or can't be made small enough. */
export function makePicture(
  key: string,
  options: PictureOptions,
): Promise<MadePicture | "inCloud" | null> {
  return native.makePicture(key, options);
}

/** Calls `changed` with whether the iPad is on any network: once at first, then each time something
 *  about its networks changes, whether or not the answer does. */
export function followNetworks(changed: (isOnline: boolean) => void): void {
  native.addListener("onNetworks", ({ isOnline }) => changed(isOnline));
}

/** Shows a painting from its top-left corner, once the iPad has painted it. The paint soaks in when
 *  it's shuffled, or as `soaks` turns true. */
export const PaintedView: ComponentType<{
  painting: PaintingToShow | null;
  soaks: boolean;
  style?: StyleProp<ViewStyle>;
}> = requireNativeView("FoyerDocuments", "PaintedView");

/** Shows the grain of the paper that `drawGrain` drew last. */
export const GrainView: ComponentType<{ style?: StyleProp<ViewStyle> }> = requireNativeView(
  "FoyerDocuments",
  "GrainView",
);

/** A key someone pressed, by the names a browser gives it and those held with it. */
export type PressedKey = {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  repeat: boolean;
};

/** Calls on a `WritingField`. */
export type WritingFieldHandle = {
  /** Lets go of the caret. */
  leave(): Promise<void>;
};

type Chosen = { from: number; to: number };

/** The field over words that are drawn under it in `letters`. It tells of all that's done in it, in
 *  order, each with its `count`, and takes in what's said of its words once that has `seen` as many. */
export const WritingField: ComponentType<
  ViewProps & {
    ref?: Ref<WritingFieldHandle>;
    words: string;
    /** How many of the things that were done in it `words` counts in. */
    seen: number;
    /** Where the caret goes when `words` aren't what was typed: from where and to where, or nothing. */
    caret: readonly number[];
    /** The caret it has to take, as which time it's asked, from where and to where, or nothing. */
    asked: readonly number[];
    letters: Letters;
    /** The colour of the caret and of what's chosen. */
    colour: string;
    label: string;
    /** Whether it takes touches while no one types, as a title's does. */
    isTitle: boolean;
    /** The keys that go to the app wherever the caret is. */
    listKeys: readonly string[];
    /** Says what someone typed: the words now, those before, and where the caret is. */
    onTyped?: (event: {
      nativeEvent: { words: string; before: string; caret: number; count: number };
    }) => void;
    /** Says what someone chose in `words`, which are those it has. */
    onChosen?: (event: { nativeEvent: Chosen & { words: string } }) => void;
    /** Says someone put the caret in it. */
    onEntered?: (event: { nativeEvent: Chosen }) => void;
    /** Says it took the caret it was `asked` to. */
    onTook?: (event: { nativeEvent: { asked: number } }) => void;
    /** Says the caret left it, and no other field took it. */
    onLeft?: () => void;
    /** Says a key was pressed that's for the app. What's typed after it waits until it was seen. */
    onKey?: (event: {
      nativeEvent: PressedKey & Chosen & { words: string; count: number };
    }) => void;
    style?: StyleProp<ViewStyle>;
  }
> = requireNativeView("FoyerDocuments", "WritingField");

/** Keys that do something, which iPadOS lists by their `title` while someone holds ⌘. They can be
 *  pressed always, on the page but in no field that isn't a `WritingField`, or only in the words of
 *  one or of a row's. */
export type Shortcut = {
  key: string;
  alt?: boolean;
  meta?: boolean;
  shift?: boolean;
  title?: string;
  when: "always" | "page" | "words" | "row";
};

/** Hears a keyboard for the views in it: `shortcuts`, and every key while no field has the caret.
 *  The keys pressed in a `WritingField` go to that. */
export const KeysView: ComponentType<{
  shortcuts: readonly Shortcut[];
  onKey?: (event: { nativeEvent: PressedKey }) => void;
  /** Says whether a keyboard of its own is attached to the iPad. */
  onAttached?: (event: { nativeEvent: { attached: boolean } }) => void;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}> = requireNativeView("FoyerDocuments", "KeysView");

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
