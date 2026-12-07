import { type Layout, sizes, spacing } from "../design/tokens";
import type { Box } from "../page/beside-list";
import type { Size } from "../page/sheet-camera";

/** How wide a sheet can be on a wide screen, by what it holds: the capture, or a question or a
 *  search. */
export type SheetWidth = keyof typeof sizes.sheet;

/** The room the system takes at each edge of the window, such as the status bar and the home
 *  indicator. */
export type Insets = { top: number; right: number; bottom: number; left: number };

/** Where a sheet lies in the layer over a view: its left edge, its width, how far its foot is from
 *  the layer's foot, and how tall it can grow. */
export type SheetPlace = { left: number; width: number; bottom: number; maxHeight: number };

/** Where a sheet lies in `layer`, above the `keyboard`: on a phone, across the foot, just in from
 *  each side; on a wide screen, at the foot of the view's `list`, never over the page beside it,
 *  or in the middle without one. `list` is a box in the layer's points, margins included. */
export function sheetPlace({
  layer,
  layout,
  width,
  keyboard,
  insets,
  list,
}: {
  layer: Size;
  layout: Layout;
  width: SheetWidth;
  keyboard: number;
  insets: Insets;
  list: Box | null;
}): SheetPlace {
  const edge = layout.wide ? layout.margin : spacing.small;
  const bottom = Math.max(insets.bottom + edge, keyboard + spacing.small);
  const maxHeight = Math.max(0, layer.height - bottom - insets.top - edge);
  if (!layout.wide) {
    return {
      left: insets.left + edge,
      width: Math.max(0, layer.width - insets.left - insets.right - edge * 2),
      bottom,
      maxHeight,
    };
  }
  const room = list
    ? { left: list.left + edge, width: list.width - edge * 2 }
    : { left: insets.left + edge, width: layer.width - insets.left - insets.right - edge * 2 };
  const shown = Math.max(0, Math.min(sizes.sheet[width], room.width));
  return {
    left: list ? room.left : room.left + (room.width - shown) / 2,
    width: shown,
    bottom,
    maxHeight,
  };
}

/** Whether a sheet `height` points tall, pulled `dy` points down and let go moving down at `speed`
 *  points a millisecond, goes away, rather than springing back into its place. */
export function pulledAway(dy: number, height: number, speed: number): boolean {
  if (speed > 0.5) return true;
  if (speed < -0.5 || height <= 0) return false;
  return dy / height > 0.3;
}
