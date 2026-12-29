import { staysWithin } from "../frame/finger";

/** Keeps a finger that sets off to a side of `element` from flinging the page, until what it gives is
 *  called. Chrome flings it even where nothing scrolls that way, and then takes a tap that comes soon
 *  after only as what stops it. */
export function keepFromFlinging(element: HTMLElement): () => void {
  let from = { x: 0, y: 0 };
  let goesAside: boolean | null = null;
  const landed = ({ touches: [touch, another] }: TouchEvent) => {
    if (!touch || another) return;
    from = { x: touch.clientX, y: touch.clientY };
    goesAside = null;
  };
  const moved = (event: TouchEvent) => {
    const [touch] = event.touches;
    if (!touch) return;
    const across = Math.abs(touch.clientX - from.x);
    const down = Math.abs(touch.clientY - from.y);
    goesAside ??= across > down && Math.hypot(across, down) > staysWithin;
    if (goesAside && event.cancelable) event.preventDefault();
  };
  element.addEventListener("touchstart", landed, { passive: true });
  element.addEventListener("touchmove", moved, { passive: false });
  return () => {
    element.removeEventListener("touchstart", landed);
    element.removeEventListener("touchmove", moved);
  };
}
