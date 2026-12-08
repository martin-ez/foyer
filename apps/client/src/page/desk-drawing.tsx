import type { PageSize } from "@foyer/shared";
import type { ReactNode } from "react";
import { BlurMask, Fill, Group, Rect } from "react-native-skia";
import { colours, depth, turnedPages } from "../design/tokens";
import { type Bound, PageDrawing, type Ruling } from "./page-drawing";
import type { Camera } from "./sheet-camera";

/** The Skia elements of a page lying on the desk, where `camera` puts it, with its shadow, or its
 *  sheets' own, what's printed on it and `children`, Skia elements in its own points, all in one
 *  group, so everything on the page moves and zooms together. A `bare` desk is left undrawn, for
 *  what lies under the page to show as it turns. */
export function DeskDrawing({
  page,
  ruling,
  bound,
  camera,
  bare = false,
  children,
}: {
  page: PageSize;
  ruling?: Ruling;
  /** How the page lies open in its notebook, with the edges of the pages turned before it. */
  bound?: Bound;
  camera: Camera;
  bare?: boolean;
  children?: ReactNode;
}) {
  const { x, y, scale } = camera;
  const width = page.width * scale;
  const height = page.height * scale;
  return (
    <>
      {bare ? null : <Fill color={colours.surface} />}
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
        {turnedPages(bound?.turned ?? 0)
          .reverse()
          .map((edge) => (
            <Rect
              key={edge.x}
              x={edge.x}
              y={edge.y}
              width={page.width}
              height={page.height}
              color={edge.colour}
            />
          ))}
        <PageDrawing size={page} ruling={ruling} bound={bound}>
          {children}
        </PageDrawing>
      </Group>
    </>
  );
}
