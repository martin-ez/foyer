import { Platform } from "react-native";

/** Keeps the click a mouse sends as it lets go of a swipe or a drag from pressing what's under it,
 *  such as the row the swipe started on. Call it as the gesture is let go. */
export function ignoreTheClickAfterASwipe() {
  if (Platform.OS !== "web") return;
  const ignore = (event: MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
  };
  window.addEventListener("click", ignore, { capture: true, once: true });
  setTimeout(() => window.removeEventListener("click", ignore, { capture: true }));
}
