import { useEffect, useState } from "react";
import type { TextStyle } from "react-native";

const none: TextStyle = {};

/** Turns words grey `after` that many milliseconds once they're to be `grey`: whether they take
 *  the grey tone now, and the style that has them turn. */
export function useTurnsGrey(grey: boolean, after: number): { isGrey: boolean; turns: TextStyle } {
  const [isGrey, setGrey] = useState(grey);
  useEffect(() => {
    if (!grey) return setGrey(false);
    const waited = setTimeout(() => setGrey(true), after);
    return () => clearTimeout(waited);
  }, [grey, after]);
  return { isGrey: grey && isGrey, turns: none };
}
