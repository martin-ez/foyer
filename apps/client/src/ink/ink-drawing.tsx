import { timestampMs } from "@bufbuild/protobuf/wkt";
import type { Stroke } from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import { Fragment } from "react";
import { Group, Path, type Skia } from "react-native-skia";
import type { ShownInk } from "./ink-from";
import { outlineOf } from "./stroke-outline";

/** Strokes drawn in their colours, in a page's own points, stacked in the order the pen touched
 *  down, and `widen` points wider than they are, as on a page drawn small. */
export function InkDrawing({
  skia,
  strokes,
  widen = 0,
}: {
  skia: typeof Skia;
  strokes: readonly Stroke[];
  widen?: number;
}) {
  return (
    <>
      {inDrawingOrder(strokes).map((stroke) => {
        const outline = outlineOf(skia, stroke);
        const colour = colourOf(stroke);
        return (
          <Fragment key={stroke.id}>
            <Path path={outline} color={colour} />
            {widen > 0 ? (
              <Path
                path={outline}
                color={colour}
                style="stroke"
                strokeWidth={widen}
                strokeJoin="round"
              />
            ) : null}
          </Fragment>
        );
      })}
    </>
  );
}

/** The ink of other pages a page shows, each within its box, with its page's top-left corner at
 *  the box's and cut off at the box's edges, such as a week's days' ink in their columns. */
export function InkFromPages({ skia, shown }: { skia: typeof Skia; shown: readonly ShownInk[] }) {
  return (
    <>
      {shown
        .filter(({ strokes }) => strokes.length > 0)
        .map(({ pageId, box, strokes }) => (
          <Group key={pageId} clip={box}>
            <Group transform={[{ translateX: box.x }, { translateY: box.y }]}>
              <InkDrawing skia={skia} strokes={strokes} />
            </Group>
          </Group>
        ))}
    </>
  );
}

/** Strokes in the order the pen touched down, with strokes drawn at the same moment settled by
 *  id. */
export function inDrawingOrder(strokes: readonly Stroke[]): Stroke[] {
  const drawnAt = (stroke: Stroke) => (stroke.drawnAt ? timestampMs(stroke.drawnAt) : 0);
  return [...strokes].sort((a, b) => drawnAt(a) - drawnAt(b) || a.id.localeCompare(b.id));
}

function colourOf(stroke: Stroke): string {
  return `#${stroke.colour.toString(16).padStart(6, "0")}`;
}
