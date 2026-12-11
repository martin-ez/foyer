import type { PageSize } from "@foyer/shared";
import type { Stroke } from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import { Group, type Skia } from "react-native-skia";
import type { LaidOutGroup } from "../text/text-layout";
import { PageDrawing, type Ruling } from "./page-drawing";
import { StackedDrawing } from "./stacked-drawing";
import { inkAndText } from "./things-on-page";

/** The Skia elements of a page drawn small, `width` points wide, from its top-left corner: its
 *  paper, what's printed on it, and its text and ink, stacked in the order they were placed, the
 *  ink `widen` points wider, in those small points, than it is, so writing still shows. */
export function PageInSmall({
  skia,
  size,
  ruling,
  text,
  strokes,
  width,
  widen,
}: {
  skia: typeof Skia;
  size: PageSize;
  ruling?: Ruling;
  text: readonly LaidOutGroup[];
  strokes: readonly Stroke[];
  width: number;
  widen: number;
}) {
  const scale = width / size.width;
  return (
    <Group transform={[{ scale }]}>
      <PageDrawing size={size} ruling={ruling}>
        <StackedDrawing
          skia={skia}
          drawn={inkAndText(strokes, text)}
          page={size}
          widen={widen / scale}
        />
      </PageDrawing>
    </Group>
  );
}
