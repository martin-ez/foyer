import { type Layout, sizes, spacing } from "../design/tokens";
import type { Box } from "../page/beside-list";
import type { Size } from "../page/sheet-camera";

/** Where the message that offers Undo lies in the view's frame: its left edge, its width, and how
 *  far its foot is from the frame's foot. */
export type UndoPlace = { left: number; width: number; bottom: number };

/** Where the message that offers Undo lies in `frame`, above the `keyboard`: on a phone, in the
 *  middle of the foot above the capture button; on a wide screen, at the foot of the view's `list`
 *  beside the capture button there, or in the middle of the foot without one. */
export function undoPlace({
  frame,
  layout,
  keyboard,
  list,
}: {
  frame: Size;
  layout: Layout;
  keyboard: number;
  /** The view's list, as a box in the frame's points, margins included. */
  list: Box | null;
}): UndoPlace {
  const { margin } = layout;
  const aboveKeyboard = keyboard > 0 ? keyboard + spacing.small : 0;
  if (layout.wide && list) {
    const room = list.width - margin * 2 - sizes.capture.wide - spacing.medium;
    const foot = frame.height - list.top - list.height + margin;
    return {
      left: list.left + margin,
      width: Math.max(0, Math.min(sizes.message.width, room)),
      bottom: Math.max(foot, aboveKeyboard),
    };
  }
  const corner = layout.wide ? sizes.captureCorner.wide : sizes.captureCorner.phone;
  const foot = layout.wide ? corner.bottom : corner.bottom + sizes.capture.phone + spacing.medium;
  const width = Math.max(0, Math.min(sizes.message.width, frame.width - margin * 2));
  return {
    left: (frame.width - width) / 2,
    width,
    bottom: Math.max(foot, aboveKeyboard),
  };
}
