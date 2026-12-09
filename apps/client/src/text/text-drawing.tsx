import type { Box, PageSize } from "@foyer/shared";
import { DashPathEffect, Group, Line, Paragraph } from "react-native-skia";
import { colours, pageText } from "../design/tokens";
import type { Point } from "../page/sheet-camera";
import type { LaidOutGroup } from "./text-layout";

/** The Skia elements of a page's text groups, bottom first, in the page's own points, cut off at
 *  the page's edges. A group given a box, as another page's shown in one of this page's boxes, is
 *  drawn with its page's top-left corner at the box's, and cut off at the box's edges. A group that
 *  runs past the bottom of its page is marked there. `moved` draws one group moved by some
 *  distance, as while it's dragged. */
export function TextDrawing({
  groups,
  page,
  moved,
}: {
  groups: readonly (LaidOutGroup & { box?: Box })[];
  page: PageSize;
  moved?: { groupId: string; by: Point } | null;
}) {
  return (
    <Group clip={{ x: 0, y: 0, width: page.width, height: page.height }}>
      {groups.map((laidOut) => {
        const { group, box } = laidOut;
        const by = moved?.groupId === group.id ? moved.by : { x: 0, y: 0 };
        const drawn = (
          <GroupDrawing laidOut={laidOut} by={by} bottom={box?.height ?? page.height} />
        );
        if (!box) return <Group key={group.id}>{drawn}</Group>;
        return (
          <Group key={group.id} clip={box}>
            <Group transform={[{ translateX: box.x }, { translateY: box.y }]}>{drawn}</Group>
          </Group>
        );
      })}
    </Group>
  );
}

/** A group's blocks, moved by some distance, in its page's points, marked where it runs past the
 *  page's bottom. */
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
              y={y + block.top}
              width={pageText.markerWidth}
            />
          ) : null}
          <Paragraph
            paragraph={block.paragraph}
            x={x + block.left}
            y={y + block.top}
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
