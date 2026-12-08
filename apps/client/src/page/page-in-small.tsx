import type { PageSize } from "@foyer/shared";
import type { Stroke } from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import { Group, type Skia } from "react-native-skia";
import { InkDrawing } from "../ink/ink-drawing";
import { TextDrawing } from "../text/text-drawing";
import type { LaidOutGroup } from "../text/text-layout";
import { PageDrawing, type Ruling } from "./page-drawing";

/** The Skia elements of a page drawn small, `width` points wide, from its top-left corner: its
 *  paper, what's printed on it, its text and its ink, the ink `widen` points wider, in those small
 *  points, than it is, so writing still shows. */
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
        <TextDrawing groups={text} page={size} />
        <InkDrawing skia={skia} strokes={strokes} widen={widen / scale} />
      </PageDrawing>
    </Group>
  );
}
