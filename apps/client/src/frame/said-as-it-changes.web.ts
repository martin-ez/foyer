import type { AccessibilityProps } from "react-native";

/** Has screen readers say what a view says each time that changes. Gives the props of the view,
 *  whose words a browser reads by itself. */
export function useSaidAsItChanges(
  _: string | { readonly words: string } | null,
): AccessibilityProps {
  return { "aria-live": "polite" };
}
