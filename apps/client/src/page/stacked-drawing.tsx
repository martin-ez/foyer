import type { Box, PageSize } from "@foyer/shared";
import type { Stroke } from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import { Group, type Skia } from "react-native-skia";
import { InkDrawing } from "../ink/ink-drawing";
import { TextGroupDrawing } from "../text/text-drawing";
import type { LaidOutGroup } from "../text/text-layout";
import type { Point } from "./sheet-camera";

/** Ink or text a page draws: a stroke, or a laid-out text group `by` points from where it lies, as
 *  while it's dragged. One of another page, shown in one of the page's boxes, has that `box`. */
export type Drawn = { stroke: Stroke; box?: Box } | { text: LaidOutGroup; box?: Box; by?: Point };

/** The Skia elements of ink and text on a page, in its own points, in the order given, bottom
 *  first, cut off at its edges: each in its box, if it has one, with its page's top-left corner at
 *  the box's and cut off at the box's edges. Ink is drawn `widen` points wider than it is, as on a
 *  page drawn small. */
export function StackedDrawing({
  skia,
  drawn,
  page,
  widen,
}: {
  skia: typeof Skia;
  drawn: readonly Drawn[];
  page: PageSize;
  widen?: number;
}) {
  return (
    <Group clip={{ x: 0, y: 0, width: page.width, height: page.height }}>
      {inBatches(drawn).map((batch) =>
        "strokes" in batch ? (
          <InkInBox
            key={batch.key}
            skia={skia}
            strokes={batch.strokes}
            box={batch.box}
            widen={widen}
          />
        ) : (
          <TextGroupDrawing
            key={batch.key}
            laidOut={batch.text}
            box={batch.box}
            page={page}
            by={batch.by}
          />
        ),
      )}
    </Group>
  );
}

/** Whether what's drawn holds any ink, which is slow to draw again in every frame. */
export function holdsInk(drawn: readonly Drawn[]): boolean {
  return drawn.some((each) => "stroke" in each);
}

/** Whether two lists draw the same, being the same strokes and laid-out groups in the same boxes. */
export function sameDrawn(a: readonly Drawn[], b: readonly Drawn[]): boolean {
  return (
    a.length === b.length &&
    a.every((each, index) => {
      const other = b[index];
      if (!other || each.box !== other.box) return false;
      if ("stroke" in each) return "stroke" in other && each.stroke === other.stroke;
      return "text" in other && each.text === other.text && each.by === other.by;
    })
  );
}

type Batch =
  | { key: string; strokes: Stroke[]; box?: Box }
  | { key: string; text: LaidOutGroup; box?: Box; by?: Point };

function inBatches(drawn: readonly Drawn[]): Batch[] {
  const batches: Batch[] = [];
  for (const each of drawn) {
    const last = batches.at(-1);
    if (!("stroke" in each)) {
      batches.push({ key: `text ${each.text.group.id}`, ...each });
    } else if (last && "strokes" in last && last.box === each.box) {
      last.strokes.push(each.stroke);
    } else {
      batches.push({ key: `ink ${each.stroke.id}`, strokes: [each.stroke], box: each.box });
    }
  }
  return batches;
}

function InkInBox({
  skia,
  strokes,
  box,
  widen,
}: {
  skia: typeof Skia;
  strokes: readonly Stroke[];
  box?: Box;
  widen?: number;
}) {
  const ink = <InkDrawing skia={skia} strokes={strokes} widen={widen} />;
  if (!box) return <Group>{ink}</Group>;
  return (
    <Group clip={box}>
      <Group transform={[{ translateX: box.x }, { translateY: box.y }]}>{ink}</Group>
    </Group>
  );
}
