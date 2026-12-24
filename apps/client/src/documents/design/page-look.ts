import { setStatusBarStyle } from "expo-status-bar";
import type { Design } from "./design";

/** Gives what iPadOS draws over Foyer's own views the look of the design: its status bar in the
 *  light or the dark. */
export function lookOfPage({ dark }: Pick<Design, "colours" | "dark" | "lines">) {
  setStatusBarStyle(dark ? "light" : "dark");
}

/** Does nothing on the iPad, whose status bar lies over Foyer's own views. */
export function useTopColour(_colour: string | null) {}
