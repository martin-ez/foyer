import type { Box, PageSize } from "@foyer/shared";
import { DashPathEffect, Group, Line, Paragraph } from "react-native-skia";
import { colours, pageText } from "../design/tokens";
import type { Point } from "../page/sheet-camera";
import type { LaidOutGroup } from "./text-layout";

/** The Skia elements of one text group, in its page's points, or within `box`, with its page's
 *  corner at the box's and cut off at the box's edges, `by` points from where it lies. A group past
 *  its page's bottom is marked there. */
export function TextGroupDrawing({
  laidOut,
  box,
  page,
  by = still,
}: {
  laidOut: LaidOutGroup;
  box?: Box;
  page: PageSize;
  by?: Point;
}) {
  const drawn = <GroupDrawing laidOut={laidOut} by={by} bottom={box?.height ?? page.height} />;
  if (!box) return <Group>{drawn}</Group>;
  return (
    <Group clip={box}>
      <Group transform={[{ translateX: box.x }, { translateY: box.y }]}>{drawn}</Group>
    </Group>
  );
}

const still: Point = { x: 0, y: 0 };

function GroupDrawing({
  laidOut: { group, height, blocks },
  by,
  bottom,
}: {
  laidOut: LaidOutGroup;
  by: Point;
  bottom: number;
}) {
  const x = group.x + by.x;
  const y = group.y + by.y;
  return (
    <>
      {blocks.map((block) => (
        <Group key={block.id}>
          {block.marker ? (
            <Paragraph
              paragraph={block.marker}
              x={x + block.markerLeft}
              y={y + block.top + block.drop}
              width={pageText.markerWidth}
            />
          ) : null}
          <Paragraph
            paragraph={block.paragraph}
            x={x + block.left}
            y={y + block.top + block.drop}
            width={block.width}
          />
        </Group>
      ))}
      {y + height > bottom ? (
        <Line
          p1={{ x, y: bottom - pageText.cut.width / 2 }}
          p2={{ x: x + group.width, y: bottom - pageText.cut.width / 2 }}
          color={colours.red}
          strokeWidth={pageText.cut.width}
          style="stroke"
        >
          <DashPathEffect intervals={[...pageText.cut.dashes]} />
        </Line>
      ) : null}
    </>
  );
}
