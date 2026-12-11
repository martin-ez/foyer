import { useEffect } from "react";
import { AppState, Platform } from "react-native";
import { foyerLeft, foyerOpened } from "./today";

/** Tells the views when Foyer leaves the screen and when it's opened again: the iPad app going into
 *  the background and coming back, and on the web, its tab hidden and shown or its window leaving
 *  and taking the focus. */
export function useOpenings(): void {
  useEffect(() => {
    const web = Platform.OS === "web" && typeof window !== "undefined";
    let focused = !web || document.hasFocus();
    const heard = () => {
      if (AppState.currentState === "active" && focused) foyerOpened();
      else foyerLeft();
    };
    const focus = () => {
      focused = true;
      heard();
    };
    const blur = () => {
      focused = false;
      heard();
    };
    heard();
    const subscription = AppState.addEventListener("change", heard);
    if (web) {
      window.addEventListener("focus", focus);
      window.addEventListener("blur", blur);
    }
    return () => {
      subscription.remove();
      if (web) {
        window.removeEventListener("focus", focus);
        window.removeEventListener("blur", blur);
      }
    };
  }, []);
}
