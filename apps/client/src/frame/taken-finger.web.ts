import type { ViewProps } from "react-native";

/** Takes the finger on the screen for something it holds, from what it pressed and what it would
 *  scroll, until what it gives is called. In a browser, what's held stops the touches itself. */
export function takeFinger(): () => void {
  return () => {};
}

/** Keeps taps in `page` from pressing what's there while `isTaken` says that something else listens
 *  for them, until what it gives is called. In a browser, that one stops their clicks itself. */
export function leaveTaps(_page: HTMLElement, _isTaken: () => boolean): () => void {
  return () => {};
}

/** Props for a view around pages, which leaves their taps as `leaveTaps` asks. */
export const leavesTaps: ViewProps = {};
