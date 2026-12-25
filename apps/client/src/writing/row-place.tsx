import { type ReactNode, useDeferredValue, useState } from "react";
import { type PointerEvent, type StyleProp, View, type ViewStyle } from "react-native";
import { stylesFrom } from "../design/design";
import { useIsOpened } from "../frame/parts";
import { useRead } from "../household/household-context";
import { useHolding, useRowHeld } from "../moving/holding-context";
import { FoundTint, LitRow, useFadingStyle } from "../moving/lit-row";
import { useSorted } from "../moving/sorting-context";
import type { Writer } from "../sync/sync";
import type { At } from "./editor";
import { useOn } from "./editor-context";
import { Dots, OpenArrow, type useRowParts, WriterChip } from "./row-pieces";

/** The views of a row that something else needs to find: all of it, what opens it, and its mark and
 *  its name. */
export type RowViews = ReturnType<typeof useRowParts>;

/** What the arrow of a row opens, called `name`. In one with a mark that shows what's inside it,
 *  the arrow is `byFold`: beside that mark, or under it. `top` is how far down its words start. */
export type Opens = {
  name: string;
  byFold?: "beside" | "under" | null;
  top?: { paddingTop: number };
  onPress: () => void;
};

/** Where a row lies on its page, with what every row shows: that it's inside an item, held, chosen
 *  or being sorted, who else is writing in it, and once someone types in it or points at it, the
 *  arrow that opens it. A mouse over it also shows the dots to take hold of it by. */
export function RowPlace({
  at,
  place = at.id,
  parts,
  writer,
  isInner = at.parentId !== at.paper.id,
  opens,
  style,
  children,
  ...rest
}: {
  at: At;
  /** What tells the row from others of the same item on the page. */
  place?: string;
  parts: RowViews;
  writer: Writer | null;
  isInner?: boolean;
  opens?: Opens | null;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const { paper, id, parentId } = at;
  const styles = useStyles();
  const holding = useHolding();
  const held = useRowHeld(id);
  const isChoosing = useRead(holding.chosen, (now) => now !== null);
  const sorted = useSorted(paper, isInner ? parentId : id);
  const fading = useFadingStyle(sorted === "faded");
  const isOn = useOn(at) !== null;
  const isOpened = useIsOpened(id, place);
  const [isPointedAt, setPointedAt] = useState(false);
  const isFree = useRead(holding.held, (now) => isPointedAt && now === null);
  const isPointed = useDeferredValue(isFree) && sorted === null;
  const showsArrow = opens && !isOpened && !isChoosing && (isOn || isPointed);
  return (
    <View
      ref={parts.row}
      {...rest}
      onPointerEnter={({ nativeEvent: { pointerType } }: PointerEvent) =>
        setPointedAt(pointerType === "mouse")
      }
      onPointerLeave={() => setPointedAt(false)}
      style={[
        isInner && styles.inner,
        writer !== null && styles.written,
        held === "held" && styles.held,
        fading,
        style,
      ]}
    >
      {held === "chosen" || sorted === "lit" ? <LitRow /> : null}
      <FoundTint paper={paper} id={id} />
      {children}
      {showsArrow ? <OpenArrow {...opens} /> : null}
      {isPointed && holding.canHold(paper, id) ? <Dots isInner={isInner} top={opens?.top} /> : null}
      <WriterChip writer={writer} />
    </View>
  );
}

const useStyles = stylesFrom(({ grow }) => ({
  inner: { paddingLeft: grow(34) },
  written: { paddingRight: grow(30) },
  held: { opacity: 0.28 },
}));
