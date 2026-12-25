import { use, useEffect, useRef } from "react";
import type { AccessibilityProps } from "react-native";
import { sayOnceSettled } from "../ipad/voice-over";
import { PagePartsContext } from "./parts";

/** Has screen readers say what a view says each time that changes, but not as it first shows, nor
 *  while its page is out of sight. `said` is the view's words, or an object with them, which is said
 *  again when it's another one with the same words. Gives the props of the view. */
export function useSaidAsItChanges(
  said: string | { readonly words: string } | null,
): AccessibilityProps {
  const { inSight } = use(PagePartsContext);
  const isShown = useRef(false);
  useEffect(() => {
    const words = typeof said === "string" ? said : said?.words;
    if (isShown.current && words && inSight.get()) return sayOnceSettled(words);
    isShown.current = true;
  }, [said, inSight]);
  return {};
}
