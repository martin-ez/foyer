import { memo, type ReactNode, useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { designOnColumn, OwnDesign, stylesFrom, useDesign } from "../design/design";
import { Grain, grain } from "../design/grain";
import { clipped, fromCorner, inertWhen, unseen } from "../design/views";
import { ColumnContext } from "./column";
import type { ColumnBox } from "./columns";
import { FrameContext, type FrameParts, PageTrailContext, useFrame } from "./frame-context";
import { JoinedRow } from "./joined-row";
import { joinsOf, type LeftJoin } from "./joins";
import { type PageParts, PagePartsContext, usePart } from "./parts";
import { Pieces } from "./pieces";
import { leavesTaps } from "./taken-finger";
import { lastOf, levelAt, type Step, type Trail } from "./trail";

/** One of the pages on the way to the one someone is on, or beside it, of which only those in
 *  `front` take touches. */
export type LayerProps = {
  trail: Trail;
  front: boolean;
  seen: boolean;
  parts: PageParts;
  /** The column it is on a wide screen, or null on a phone, where it's the whole screen. */
  box: ColumnBox | null;
  height: number;
  above: number;
  /** The page that's open beside it, which its row there is joined to. */
  opened: Step | null;
  /** The row that's still joined to a page on its way off. */
  left: LeftJoin | null;
  prepare: FrameParts["prepare"];
};

export const Layer = memo(
  function Layer(props: LayerProps) {
    const { trail, front, seen, parts, box, height, above, opened, left } = props;
    const { places, library } = useFrame();
    const styles = useStyles();
    const design = useDesign();
    const { beside, colours, radii } = design;
    const index = trail.length - 1;
    const { id } = lastOf(trail);
    const { hue, name } = library.useFacts(id) ?? { hue: "inbox" as const, name: "" };
    const isWhole = library.isWhole(id);
    const level = isWhole ? 0 : Math.min(levelAt(trail, index), deepest);
    useLayoutEffect(() => parts.opened.set(opened), [parts, opened]);
    useLayoutEffect(() => parts.inSight.set(seen), [parts, seen]);
    const isColumn = box !== null;
    useLayoutEffect(() => {
      const { page } = parts;
      if (!page || !isColumn) return;
      const pressed = () => places.use(id);
      page.addEventListener("pointerdown", pressed, true);
      return () => page.removeEventListener("pointerdown", pressed, true);
    }, [parts, isColumn, places, id]);
    const width = box?.width ?? 0;
    const column = useMemo(() => {
      if (width === 0) return null;
      const onClose = index > 0 && !isWhole ? () => places.closeFrom(index) : null;
      return { width, height, onClose, isWhole };
    }, [width, height, index, isWhole, places]);
    const page = usePart(parts, "page");
    const sheet = usePart(parts, "sheet");
    const inside = usePart(parts, "inside");
    const { levels, levelEdge } = colours.hues[hue];
    const contents = (
      <PagePartsContext value={parts}>
        <PageTrailContext value={trail}>
          <ColumnContext value={column}>
            <OwnDesign design={box ? designOnColumn(design, hue, level) : design}>
              <FromPage id={id} prepare={props.prepare}>
                <PageOf id={id} />
              </FromPage>
            </OwnDesign>
          </ColumnContext>
        </PageTrailContext>
      </PagePartsContext>
    );
    return (
      <View
        ref={page}
        {...leavesTaps}
        {...inertWhen(!front)}
        {...(box ? { role: "region", "aria-label": id === "calendar" ? "Calendar" : name } : {})}
        style={[
          StyleSheet.absoluteFill,
          box
            ? {
                left: box.left,
                right: "auto",
                width: box.width,
                top: beside.top,
                bottom: beside.bottom,
                zIndex: above,
              }
            : clipped,
          !seen && unseen,
        ]}
        onFocus={box ? () => places.use(id) : undefined}
      >
        <View
          ref={sheet}
          style={[StyleSheet.absoluteFill, fromCorner, !box && [styles.paper, grain]]}
        >
          {box ? (
            <Pieces
              paper={levels[level] ?? colours.paper}
              edge={level > 0 ? levelEdge : colours.edge}
              corner={radii.card}
            />
          ) : (
            <Grain />
          )}
        </View>
        <View ref={inside} style={[StyleSheet.absoluteFill, clipped, box && styles.inside]}>
          {contents}
        </View>
        {(box ? joinsOf(opened, left) : []).map(({ step, leftWidth }) => (
          <JoinedRow
            key={`${step.id} ${step.row}`}
            parts={parts}
            opened={step}
            leftWidth={leftWidth}
            level={Math.min(level + 1, deepest)}
          />
        ))}
      </View>
    );
  },
  (before, after) =>
    JSON.stringify(before.trail) === JSON.stringify(after.trail) &&
    JSON.stringify(before.opened) === JSON.stringify(after.opened) &&
    before.left === after.left &&
    before.front === after.front &&
    before.seen === after.seen &&
    before.parts === after.parts &&
    before.box?.left === after.box?.left &&
    before.box?.width === after.box?.width &&
    before.height === after.height &&
    before.above === after.above,
);

const deepest = 3;

function FromPage({
  id,
  prepare,
  children,
}: {
  id: string;
  prepare: FrameParts["prepare"];
  children: ReactNode;
}) {
  const frame = useFrame();
  const page = useRef(id);
  page.current = id;
  const latest = useRef(prepare);
  latest.current = prepare;
  const { places } = frame;
  const open = useCallback<FrameParts["open"]>(
    (other, way, row, stays) => places.open(other, way, row, page.current, stays),
    [places],
  );
  const prepares = useCallback<FrameParts["prepare"]>(
    (other, way) => latest.current(other, way, page.current),
    [],
  );
  const own = useMemo(() => ({ ...frame, open, prepare: prepares }), [frame, open, prepares]);
  return <FrameContext value={own}>{children}</FrameContext>;
}

const PageOf = memo(function PageOf({ id }: { id: string }) {
  const { library } = useFrame();
  return <library.Page id={id} />;
});

const useStyles = stylesFrom(({ colours, lines, radii }) => ({
  paper: { backgroundColor: colours.paper },
  inside: {
    zIndex: 1,
    left: lines.hair,
    right: lines.hair,
    top: lines.hair,
    bottom: lines.hair,
    borderRadius: radii.card - lines.hair,
  },
}));
