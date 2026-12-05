import type { PageSize, Ruling } from "@foyer/shared";
import type { ReactNode } from "react";

export type { Box, Ruling } from "@foyer/shared";

import { Line, Rect } from "react-native-skia";
import { colours } from "../design/tokens";

/** The colour of a page's paper. */
export const paperColour = colours.page;

/** The Skia elements of a page, in the page's own coordinates: points from its top-left corner.
 *  The same on every device, at every zoom. `children` are Skia elements drawn on the page above
 *  what's printed on it, such as its text. */
export function PageDrawing({
  size,
  ruling,
  children,
}: {
  size: PageSize;
  ruling?: Ruling;
  children?: ReactNode;
}) {
  return (
    <>
      <Rect x={0} y={0} width={size.width} height={size.height} color={paperColour} />
      {ruling?.shaded.map((box) => (
        <Rect key={`${box.x},${box.y}`} {...box} color={colours.shade} />
      ))}
      {ruling?.lines.map(({ from, to }) => (
        <Line
          key={`${from.x},${from.y},${to.x},${to.y}`}
          p1={from}
          p2={to}
          color={colours.rule}
          strokeWidth={1.5}
          style="stroke"
        />
      ))}
      {children}
    </>
  );
}
