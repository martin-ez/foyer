import { dayColumn, type PageSize } from "@foyer/shared";
import { deskMargin } from "../page/sheet-camera";

/** How tall a month's page lies `width` points wide: as wide as the desk inside its margins, with
 *  the desk's margin above it, where its weekdays are printed, and below it. */
export function monthHeightByWidth(width: number, month: PageSize): number {
  if (!(month.width > 0)) return 0;
  const scale = Math.max(0, width - deskMargin * 2) / month.width;
  return month.height * scale + deskMargin * 2;
}

/** How wide a day's page lies beside a month on a desktop, `height` points tall: its left column,
 *  as wide as it is with the page as tall as the desk inside its margins, after the room `aside`
 *  it leaves at its left for its hours. */
export function dayBesideMonthWidth(height: number, day: PageSize, aside: number): number {
  if (!(day.height > 0)) return aside;
  const scale = Math.max(0, height - deskMargin * 2) / day.height;
  return aside + dayColumn.width * scale;
}
