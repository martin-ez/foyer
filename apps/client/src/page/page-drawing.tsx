import type { PageSize, Ruling, Sheet } from "@foyer/shared";
import type { ReactNode } from "react";

export type { Box, Ruling } from "@foyer/shared";

import { BlurMask, Line, LinearGradient, Path, Points, Rect } from "react-native-skia";
import { colours, depth, lines, notebookPrint } from "../design/tokens";

/** A page open in its notebook: bound along its right edge to the next page, with `turned` pages
 *  turned before it. */
export type Bound = { turned: number };

/** The Skia elements of a page, in points from its top-left corner, the same on every device: its
 *  paper, or its sheets with their shadows, what's printed on it, and above that `children`, Skia
 *  elements such as its text. */
export function PageDrawing({
  size,
  ruling,
  bound,
  children,
}: {
  size: PageSize;
  ruling?: Ruling;
  /** How the page lies open in its notebook, which shades its right edge, where it's bound. */
  bound?: Bound;
  children?: ReactNode;
}) {
  const sheets = ruling?.sheets;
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
      {bound ? <BoundEdge size={size} /> : null}
      {ruling ? <Printed ruling={ruling} /> : null}
      {children}
    </>
  );
}

/** The Skia elements of what's printed on a page, in its points, without its paper: its dots, its
 *  guides, its rules and its margins. */
export function Printed({ ruling }: { ruling: Ruling }) {
  const ruled = (rules: Ruling["lines"], colour: string) =>
    rules.map(({ from, to }) => (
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
      {ruling.dots && ruling.dots.length > 0 ? (
        <Points
          points={[...ruling.dots]}
          mode="points"
          color={colours.dot}
          strokeWidth={notebookPrint.dot}
          strokeCap="round"
          style="stroke"
        />
      ) : null}
      {ruled(ruling.guides, colours.guide)}
      {ruled(ruling.notebookGuides ?? [], colours.notebookGuide)}
      {ruled(ruling.lines, colours.rule)}
      {ruled(ruling.margins, colours.margin)}
    </>
  );
}

function BoundEdge({ size }: { size: PageSize }) {
  const { depth: deep, from, to } = notebookPrint.bound.shade;
  const left = size.width - deep;
  return (
    <Rect x={left} y={0} width={deep} height={size.height}>
      <LinearGradient start={{ x: size.width, y: 0 }} end={{ x: left, y: 0 }} colors={[from, to]} />
    </Rect>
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
