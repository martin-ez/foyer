import { use, useLayoutEffect, useRef } from "react";
import { type HostInstance, Pressable, View } from "react-native";
import { stylesFrom, useDesign } from "../design/design";
import { Circle, Drawing } from "../design/drawing";
import { Entering } from "../design/entering";
import { WriterMark } from "../design/marks";
import { track } from "../design/moved-look";
import { elementOf } from "../design/moved-view";
import { Picture } from "../design/picture";
import { paces } from "../design/tokens";
import { keepsCaret } from "../design/views";
import { PagePartsContext } from "../frame/parts";
import { useHousehold } from "../household/household-context";
import type { Writer } from "../sync/sync";
import { usesMouse } from "./desk";
import type { Opens } from "./row-place";

/** Says who else is writing in a row, or nothing while nobody is. */
export function WriterChip({ writer }: { writer: Writer | null }) {
  const household = useHousehold();
  const styles = useStyles();
  if (!writer) return null;
  const pen = household.penOf(writer.memberId);
  return (
    <View style={styles.writer}>
      <WriterMark name={household.nameOf(writer.memberId)} pen={pen} />
    </View>
  );
}

/** The arrow that opens the page of a row. */
export function OpenArrow({ name, byFold = null, top, onPress }: Opens) {
  const { grow } = useDesign();
  const styles = useStyles();
  return (
    <Pressable
      role="button"
      aria-label={`Open ${name}`}
      {...keepsCaret}
      onPress={onPress}
      style={[
        styles.arrow,
        usesMouse() && styles.narrowArrow,
        byFold === "beside" && styles.arrowBeside,
        byFold === "under" && styles.arrowUnder,
        top && { top: top.paddingTop - grow(7) },
      ]}
    >
      {({ hovered }: { pressed: boolean; hovered?: boolean }) => (
        <Picture icon="open" size={16} line="strong" tone={hovered ? "ink" : "faint"} />
      )}
    </Pressable>
  );
}

/** How tall the mark is that shows what's inside a row, and the arrow of the row when it's under
 *  that mark, in points. */
export const foldTall = 40;
export const arrowUnderTall = 32;

const fades = { opacity: track(0, 1) };

/** The dots at the left of the row a mouse is over, to take hold of it by. */
export function Dots({ isInner, top }: { isInner: boolean; top?: Opens["top"] }) {
  const { colours, grow } = useDesign();
  const styles = useStyles();
  const place = [
    styles.dots,
    isInner && styles.innerDots,
    top && { top: top.paddingTop - grow(7) },
  ];
  return (
    <Entering look={fades} pace={paces.small} style={place}>
      <View {...{ dataSet: { [dotsData]: "" } }} {...keepsCaret} aria-hidden style={styles.grip}>
        <Drawing width={grow(8)} height={grow(14)} box={[8, 14]}>
          {[2, 7, 12].flatMap((y) =>
            [1.7, 6.3].map((x) => (
              <Circle key={`${x} ${y}`} cx={x} cy={y} r={1.4} fill={colours.grip} />
            )),
          )}
        </Drawing>
      </View>
    </Entering>
  );
}

const dotsData = "dots";

/** Whether something is part of the dots of a row. */
export function isDots(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(`[data-${dotsData}]`) !== null;
}

/** Refs for a row and its parts, which moves between pages take hold of by the row's `id`, or by its
 *  `place` where the page can have several of the same item. */
export function useRowParts(id: string, place = id) {
  const { rows } = use(PagePartsContext);
  const row = useRef<HostInstance>(null);
  const opens = useRef<HostInstance>(null);
  const mark = useRef<HostInstance>(null);
  const name = useRef<HostInstance>(null);
  useLayoutEffect(() => {
    const element = (view: HostInstance | null) => view && elementOf(view);
    rows.set(place, {
      id,
      get row() {
        return element(row.current);
      },
      get opens() {
        return element(opens.current);
      },
      get mark() {
        return element(mark.current);
      },
      get name() {
        return element(name.current);
      },
    });
    return () => {
      rows.delete(place);
    };
  }, [rows, id, place]);
  return { row, opens, mark, name };
}

const useStyles = stylesFrom(({ grow, spacing }) => ({
  arrow: {
    position: "absolute",
    zIndex: 2,
    right: 0,
    top: 0,
    width: grow(40),
    height: grow(40),
    alignItems: "flex-end",
    justifyContent: "center",
    paddingRight: grow(3),
  },
  narrowArrow: { width: grow(26) },
  dots: { position: "absolute", zIndex: 2, left: 0, top: 0 },
  innerDots: { left: grow(34) },
  grip: {
    width: grow(22),
    height: grow(40),
    alignItems: "center",
    justifyContent: "center",
    cursor: "grab",
    touchAction: "none",
  } as object,
  arrowBeside: { right: grow(36) },
  arrowUnder: { right: spacing.page - grow(2), top: grow(foldTall), height: grow(arrowUnderTall) },
  writer: {
    position: "absolute",
    right: spacing.mark,
    top: spacing.row,
    pointerEvents: "none",
  },
}));
