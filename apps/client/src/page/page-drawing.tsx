import type { PageSize, Ruling, Sheet } from "@foyer/shared";
import type { ReactNode } from "react";

export type { Box, Ruling } from "@foyer/shared";

import { BlurMask, Line, Path, Points, Rect } from "react-native-skia";
import { colours, depth, lines, notebookPrint } from "../design/tokens";

/** The Skia elements of a page, in points from its top-left corner, the same on every device: its
 *  paper, or its sheets with their shadows, what's printed on it, and above that `children`, Skia
 *  elements such as its text. */
export function PageDrawing({
  size,
  ruling,
  children,
}: {
  size: PageSize;
  ruling?: Ruling;
  children?: ReactNode;
}) {
  const sheets = ruling?.sheets;
  const ruled = (rules: Ruling["lines"] | undefined, colour: string) =>
    rules?.map(({ from, to }) => (
      <Line
        key={`${from.x},${from.y},${to.x},${to.y}`}
        p1={from}
        p2={to}
        color={colour}
        strokeWidth={lines.stroke}
        style="stroke"
      />
    ));
  return (
    <>
      <Rect
        x={0}
        y={0}
        width={size.width}
        height={size.height}
        color={sheets ? colours.surface : colours.page}
      />
      {sheets ? <SheetsOnDesk sheets={sheets} /> : null}
      {ruling?.dots && ruling.dots.length > 0 ? (
        <Points
          points={[...ruling.dots]}
          mode="points"
          color={colours.dot}
          strokeWidth={notebookPrint.dot}
          strokeCap="round"
          style="stroke"
        />
      ) : null}
      {ruled(ruling?.guides, colours.guide)}
      {ruled(ruling?.lines, colours.rule)}
      {ruled(ruling?.margins, colours.margin)}
      {children}
    </>
  );
}

function SheetsOnDesk({ sheets }: { sheets: readonly Sheet[] }) {
  const outlines = (by: { x: number; y: number }) =>
    sheets
      .map(({ x, y, width, height }) => `M${x + by.x} ${y + by.y}h${width}v${height}h${-width}Z`)
      .join("");
  return (
    <>
      {depth.page.map((shadow) => (
        <Path
          key={`${shadow.x},${shadow.y},${shadow.blur}`}
          path={outlines(shadow)}
          color={shadow.colour}
        >
          {shadow.blur > 0 ? <BlurMask blur={shadow.blur / 2} style="normal" /> : null}
        </Path>
      ))}
      {sheets.map(({ x, y, width, height, shaded }) => (
        <Rect
          key={`${x},${y}`}
          x={x}
          y={y}
          width={width}
          height={height}
          color={shaded ? colours.shade : colours.page}
        />
      ))}
    </>
  );
}
