import type { ViewProps } from "react-native";
import { holdTouches } from "../../../modules/documents";

const pages = new Map<HTMLElement, () => boolean>();

/** Takes the finger on the screen for something it holds, from what it pressed and what it would
 *  scroll, until what it gives is called. */
export function takeFinger(): () => void {
  holdTouches(true);
  return () => holdTouches(false);
}

/** Keeps taps in `page` from pressing what's there while `isTaken` says that something else listens
 *  for them, until what it gives is called. */
export function leaveTaps(page: HTMLElement, isTaken: () => boolean): () => void {
  pages.set(page, isTaken);
  return () => pages.delete(page);
}

/** Props for a view around pages, which leaves their taps as `leaveTaps` asks. */
export const leavesTaps: ViewProps = {
  onStartShouldSetResponderCapture: ({ target }) =>
    [...pages].some(([page, isTaken]) => isTaken() && page.contains(target as unknown as Node)),
};
