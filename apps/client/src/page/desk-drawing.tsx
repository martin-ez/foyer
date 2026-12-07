import type { PageSize } from "@foyer/shared";
import type { ReactNode } from "react";
import { BlurMask, Fill, Group, Rect } from "react-native-skia";
import { colours, depth } from "../design/tokens";
import { PageDrawing, type Ruling } from "./page-drawing";
import type { Camera } from "./sheet-camera";

/** The Skia elements of a page lying on the desk, where `camera` puts it, with its shadow, or its
 *  sheets' own, what's printed on it and `children`, Skia elements in its own points, all in one
 *  group, so everything on the page moves and zooms together. */
export function DeskDrawing({
  page,
  ruling,
  camera,
  children,
}: {
  page: PageSize;
  ruling?: Ruling;
  camera: Camera;
  children?: ReactNode;
}) {
  const { x, y, scale } = camera;
  const width = page.width * scale;
  const height = page.height * scale;
  return (
    <>
      <Fill color={colours.surface} />
      {(ruling?.sheets ? [] : depth.page).map((shadow) => (
        <Rect
          key={`${shadow.x},${shadow.y},${shadow.blur}`}
          x={x + shadow.x}
          y={y + shadow.y}
          width={width}
          height={height}
          color={shadow.colour}
        >
          {shadow.blur > 0 ? <BlurMask blur={shadow.blur / 2} style="normal" /> : null}
        </Rect>
      ))}
      <Group transform={[{ translateX: x }, { translateY: y }, { scale }]}>
        <PageDrawing size={page} ruling={ruling}>
          {children}
        </PageDrawing>
      </Group>
    </>
  );
}
