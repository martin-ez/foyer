import { useEffect, useRef } from "react";
import type { Place } from "../cards/card-contents";

/** Opens the first nine of `places`, in the row's order, with ⌘1 to ⌘9 on a keyboard, or Control
 *  where there's no ⌘, through `open`. */
export function usePlaceKeys(places: readonly Place[], open: (place: Place) => void): void {
  const latest = useRef({ places, open });
  latest.current = { places, open };
  useEffect(() => {
    const pressed = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      const digit = /^Digit([1-9])$/.exec(event.code)?.[1] ?? /^[1-9]$/.exec(event.key)?.[0];
      if (!digit) return;
      const place = latest.current.places[Number(digit) - 1];
      if (!place) return;
      event.preventDefault();
      latest.current.open(place);
    };
    window.addEventListener("keydown", pressed);
    return () => window.removeEventListener("keydown", pressed);
  }, []);
}
