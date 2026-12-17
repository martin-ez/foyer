import { NativeModule, requireNativeModule, requireNativeView } from "expo";
import type { ComponentType, Ref } from "react";
import type { StyleProp, ViewStyle } from "react-native";

/** What the Pencil does: writes with a pen whose width follows pressure, a line of even width, or
 *  erases whole strokes. */
export type PencilTool = "pen" | "monoline" | "eraser";

/** A stroke PencilKit drew, in the page's points, sent when the pen lifts. The Pencil's force,
 *  from 0 to 1, and tilt, in radians, are empty for a stroke drawn with the mouse. */
export type StrokeDrawn = {
  handoff: number;
  drawnAt: number;
  input: "pencil" | "finger";
  tool: "pen" | "monoline";
  colour: number;
  size: number;
  x: number[];
  y: number[];
  time: number[];
  force: number[];
  altitude: number[];
  azimuth: number[];
};

/** Where the eraser is, in the page's points, as it touches down, moves and lifts, and how many
 *  screen points one page point takes. */
export type EraserMoved = { phase: "start" | "move" | "end"; x: number; y: number; zoom: number };

/** A tool chosen in iPadOS's palette, with its ink unless it's the eraser. */
export type ToolChosen = { tool: PencilTool; colour?: number };

/** Calls on the Pencil's view. */
export type PencilViewHandle = {
  /** Says Skia drew every stroke up to hand-off `handoff`, so PencilKit can let go of them. */
  strokeDrawn(handoff: number): Promise<void>;
  /** Chooses `tool` in iPadOS's palette, in the ink `colour` if it's the pen, which tells
   *  `onToolChosen` as when someone chooses it. */
  chooseTool(tool: PencilTool, colour: number): Promise<void>;
};

/** The Pencil's view, laid over a page in its own points, inside the view that zooms the page. It
 *  takes only the Pencil's touches. */
export const PencilView: ComponentType<{
  ref?: Ref<PencilViewHandle>;
  tool: PencilTool;
  colour: number;
  size: number;
  mouseDraws?: boolean;
  /** Whether iPadOS's palette of the Pencil's tools shows over the page. */
  showsTools: boolean;
  /** The inks the palette offers the pen in; the even line takes the first. */
  inks: readonly number[];
  onStrokeDrawn?: (event: { nativeEvent: StrokeDrawn }) => void;
  onErase?: (event: { nativeEvent: EraserMoved }) => void;
  /** Says the Pencil touched the page or hovered over it. */
  onPencilSeen?: () => void;
  /** Says what's chosen in the palette. */
  onToolChosen?: (event: { nativeEvent: ToolChosen }) => void;
  /** Says, in the simulator, whether the mouse draws, as chosen beside the palette's tools. */
  onMouseDrawsChosen?: (event: { nativeEvent: { mouseDraws: boolean } }) => void;
  style?: StyleProp<ViewStyle>;
}> = requireNativeView("FoyerInk");

/** Where a page came to rest: the part of it on screen, in its own points, and how many screen
 *  points one of its points takes. */
export type PageRest = { x: number; y: number; width: number; height: number; zoom: number };

/** A view laid over a page in its own points, inside the view that zooms it. Once the page comes
 *  to rest, it draws the text of the views on screen at that zoom, and says where the page rests. */
export const SharpZoomView: ComponentType<{
  onRest?: (event: { nativeEvent: PageRest }) => void;
  style?: StyleProp<ViewStyle>;
}> = requireNativeView("FoyerInk", "SharpZoomView");

/** A view laid inside another, filling it, which says as each touch on that view begins whether
 *  it's the Pencil's. It takes no touches itself. */
export const PencilTouchView: ComponentType<{
  onTouch?: (event: { nativeEvent: { pencil: boolean } }) => void;
  style?: StyleProp<ViewStyle>;
}> = requireNativeView("FoyerInk", "PencilTouchView");

/** A stroke the Pencil wrote over a field, where it lies in the field's handwriting view's points,
 *  ink included. */
export type FieldStroke = { id: string; left: number; top: number; right: number; bottom: number };

/** Calls on the handwriting view over a field. */
export type HandwritingViewHandle = {
  /** Reads the strokes `ids` as one word, giving what was read, or null when nothing was. */
  read(ids: string[]): Promise<string | null>;
  /** Takes the strokes `ids` away, fading them out over `duration` milliseconds. */
  fade(ids: string[], duration: number): Promise<void>;
  /** Takes the strokes `ids` away at once. */
  remove(ids: string[]): Promise<void>;
  /** Focuses the field, to type in it. */
  focusField(): Promise<void>;
};

/** The Pencil's view over a field, laid over it in the view that holds it, which keeps iOS's own
 *  handwriting out of the field. It takes only the Pencil's touches, and says when a finger taps
 *  the field. */
export const HandwritingView: ComponentType<{
  ref?: Ref<HandwritingViewHandle>;
  colour: number;
  size: number;
  mouseDraws?: boolean;
  onStroke?: (event: { nativeEvent: FieldStroke }) => void;
  onWriting?: (event: { nativeEvent: { writing: boolean } }) => void;
  onTap?: () => void;
  style?: StyleProp<ViewStyle>;
}> = requireNativeView("FoyerInk", "HandwritingView");

/** Whether the iPad reads handwriting on the device in the language it's set to, as iPadOS 27 does
 *  for most languages. */
export const readsHandwriting: boolean = requireNativeModule<{ readsHandwriting: boolean }>(
  "FoyerInk",
).readsHandwriting;

/** Whether the app runs in the iPad simulator, where the mouse can draw instead of the Pencil. */
export const isSimulator: boolean = requireNativeModule<{ isSimulator: boolean }>(
  "FoyerInk",
).isSimulator;

/** Where iPadOS's palette of the Pencil's tools lies in the window, in its points, and how big the
 *  window is. */
export type PaletteLying = {
  x: number;
  y: number;
  width: number;
  height: number;
  windowWidth: number;
  windowHeight: number;
};

type PaletteMoved = ({ shown: true } & PaletteLying) | { shown: false };

declare class PaletteEvents extends NativeModule<{
  onPaletteMoved: (event: PaletteMoved) => void;
}> {}

const paletteEvents = requireNativeModule<PaletteEvents>("FoyerInk");

/** Tells `listener` where iPadOS's palette lies each time it shows or moves, and null once it
 *  hides. Returns what stops it. */
export function followPalette(listener: (lying: PaletteLying | null) => void): () => void {
  const subscription = paletteEvents.addListener("onPaletteMoved", (event) => {
    if (!event.shown) {
      listener(null);
      return;
    }
    const { x, y, width, height, windowWidth, windowHeight } = event;
    listener({ x, y, width, height, windowWidth, windowHeight });
  });
  return () => subscription.remove();
}
