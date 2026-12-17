import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useState } from "react";
import {
  type AccessibilityActionEvent,
  Animated,
  Platform,
  type PointerEvent,
  Pressable,
  type PressableProps,
  StyleSheet,
  Text,
  View,
  type ViewProps,
} from "react-native";
import { useLift } from "../design/motion";
import { NotePicture, Picture } from "../design/pictures";
import { text, textState } from "../design/styles";
import { colours, holdToLift, lines, radii, sizes, spacing } from "../design/tokens";
import { spokenNote, titleOf } from "../notebook/notes";
import { SpaceName } from "../spaces/space-tab";
import type { Changing } from "./item-sheets";
import { OpenBeside } from "./open-button";
import type { RowDetail } from "./row-details";
import { useRowDrag } from "./row-drag";
import type { RowGestures } from "./row-gestures";
import { tickable } from "./task-lists";
import { RingTick, StruckTitle, type TickInk, useTickInk } from "./tick-ink";

/** The items under an item in a list: how many there are, whether they're folded away, and what
 *  folds or unfolds them. */
export type RowUnder = { count: number; folded: boolean; onFold: () => void };

/** How a row moves within its list: what it hears as it's held and dragged, whether it's the row
 *  held, lifted where it lies, whether it's hidden while it's carried elsewhere, how far down it's
 *  dragged, with the row held when it's under it, and what moves it one place up or down, when it
 *  can. */
export type RowMoving = {
  gestures: RowGestures;
  held: boolean;
  hidden?: boolean;
  by: number;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
};

/** An item as a row, indented by its depth: its tick, ticket or page, its title, crossed out in
 *  `ticked` once ticked, its second line, after its `space` where spaces meet, and its `amount` on
 *  the right, for a bill. Tapping it opens it, given `onOpen`, but with `onChange` its second line
 *  and space change it in place. `moving` lets it move. */
export function ListRow({
  item,
  depth,
  details,
  space,
  ticked,
  amount,
  more,
  under,
  moving,
  onLayout,
  onTick,
  onOpen,
  onChange,
}: {
  item: Item;
  depth: number;
  details: readonly RowDetail[];
  space?: Pick<Space, "kind" | "name" | "colour">;
  /** The colour of whoever ticked the task, or null while it's open. */
  ticked: string | null;
  /** What a bill comes to each time, as people read it, such as "$120". */
  amount?: string;
  /** Whether a task's document holds what the list doesn't show, which keeps the round button
   *  beside its title shown, rather than only under the pointer. Without it, there's none. */
  more?: boolean;
  under?: RowUnder;
  moving?: RowMoving;
  onLayout?: ViewProps["onLayout"];
  onTick: (done: boolean) => void;
  onOpen?: () => void;
  onChange?: (changing: Changing) => void;
}) {
  const drag = useRowDrag(moving?.gestures ?? stays, moving !== undefined);
  const actions = [
    ...(moving?.onMoveUp ? [{ name: "moveUp", label: "Move up" }] : []),
    ...(moving?.onMoveDown ? [{ name: "moveDown", label: "Move down" }] : []),
  ];
  const act = ({ nativeEvent }: AccessibilityActionEvent) => {
    if (nativeEvent.actionName === "moveUp") moving?.onMoveUp?.();
    if (nativeEvent.actionName === "moveDown") moving?.onMoveDown?.();
  };
  const lift = useLift(moving?.held ?? false, { rest: "printed" });
  const by = moving?.by ?? 0;
  const shifted = lift
    ? [
        styles.held,
        { boxShadow: lift.boxShadow, transform: [{ translateY: by }, ...lift.transform] },
      ]
    : by
      ? { transform: [{ translateY: by }] }
      : null;
  const hidden = moving?.hidden ? styles.hidden : null;
  const label =
    item.kind === ItemKind.EVENT
      ? `Event: ${item.title}`
      : item.kind === ItemKind.NOTE
        ? spokenNote(item)
        : amount !== undefined
          ? `${item.title}, ${amount}`
          : undefined;
  const ink = useTickInk(ticked);
  const [near, setNear] = useState(false);
  const inPlace = onChange !== undefined && (space !== undefined || details.length > 0);
  const opens = item.kind === ItemKind.TASK && more !== undefined;
  const hold: Hold = moving && Platform.OS !== "web" ? holdsStill : {};
  return (
    <Animated.View
      role="listitem"
      {...drag}
      onPointerEnter={opens ? (event) => byMouse(event) && setNear(true) : undefined}
      onPointerLeave={opens ? (event) => byMouse(event) && setNear(false) : undefined}
      onLayout={onLayout}
      style={[styles.row, { paddingLeft: depth * sizes.row.indent }, shifted, hidden]}
    >
      {tickable(item) ? (
        <RoundTick title={item.title} done={ticked !== null} ink={ink} onTick={onTick} />
      ) : (
        <KindMark kind={item.kind} />
      )}
      <View style={styles.lines}>
        <View>
          <Pressable
            accessibilityRole={onOpen ? "button" : undefined}
            accessibilityLabel={
              label === undefined || inPlace ? label : withDetails(label, space, details)
            }
            accessibilityActions={actions.length > 0 ? actions : undefined}
            onAccessibilityAction={act}
            onPress={onOpen}
            {...hold}
          >
            <StruckTitle text={titleOf(item)} look={text.entry} ink={ink} />
            {inPlace ? null : <SecondLine space={space} details={details} />}
          </Pressable>
          {opens ? (
            <OpenBeside text={titleOf(item)} look={text.entry} shown={near || more} />
          ) : null}
        </View>
        {onChange && inPlace ? (
          <LineToChange space={space} details={details} hold={hold} onChange={onChange} />
        ) : null}
      </View>
      {amount !== undefined ? (
        <Text aria-hidden style={[styles.amount, ticked !== null ? textState.done : null]}>
          {amount}
        </Text>
      ) : null}
      {under ? <FoldControl title={titleOf(item)} under={under} /> : null}
    </Animated.View>
  );
}

/** An item's second line: its space beside the space's tab, when given, then its details, an
 *  overdue date in red, cut short after `numberOfLines` when given. Nothing when there's nothing to
 *  say. */
export function SecondLine({
  space,
  details,
  numberOfLines,
}: {
  space?: Pick<Space, "kind" | "name" | "colour">;
  details: readonly RowDetail[];
  numberOfLines?: number;
}) {
  const parts = detailParts(details, space !== undefined);
  if (space) return <SpaceName space={space}>{parts}</SpaceName>;
  return parts.length > 0 ? (
    <Text style={text.detail} numberOfLines={numberOfLines}>
      {parts}
    </Text>
  ) : null;
}

function detailParts(details: readonly RowDetail[], afterSpace: boolean) {
  return details.map(({ text: said, overdue }, index) => (
    <Text key={said} style={overdue ? textState.alert : null}>
      {index > 0 || afterSpace ? " · " : ""}
      {said}
    </Text>
  ));
}

type Hold = Pick<PressableProps, "onLongPress" | "delayLongPress">;

const holdsStill: Hold = { onLongPress: () => {}, delayLongPress: holdToLift };

function LineToChange({
  space,
  details,
  hold,
  onChange,
}: {
  space?: Pick<Space, "kind" | "name" | "colour">;
  details: readonly RowDetail[];
  hold: Hold;
  onChange: (changing: Changing) => void;
}) {
  return (
    <View style={styles.secondLine}>
      {space ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`In ${spaceName(space)}`}
          accessibilityHint="Asks which space to move it to"
          hitSlop={{ bottom: spacing.small }}
          onPress={() => onChange("space")}
          style={styles.space}
          {...hold}
        >
          <SpaceName space={space} />
        </Pressable>
      ) : null}
      {details.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={details.map(({ text: said }) => said).join(", ")}
          accessibilityHint="Opens its details, to change them"
          hitSlop={{ bottom: spacing.small }}
          onPress={() => onChange("details")}
          style={styles.details}
          {...hold}
        >
          <Text style={text.detail}>{detailParts(details, space !== undefined)}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** What kind an item is, drawn before its title where it can't be ticked: a task's round box,
 *  empty, an event's ticket, or a note's page. */
export function KindMark({ kind }: { kind: ItemKind }) {
  if (kind === ItemKind.TASK) return <View style={styles.tick} />;
  return (
    <View style={styles.mark}>
      {kind === ItemKind.EVENT ? (
        <Picture picture="ticket" size={sizes.icon.small} colour={colours.faint} />
      ) : (
        <NotePicture size={sizes.mark.medium} />
      )}
    </View>
  );
}

function RoundTick({
  title,
  done,
  ink,
  onTick,
}: {
  title: string;
  done: boolean;
  ink: TickInk;
  onTick: (done: boolean) => void;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      aria-checked={done}
      accessibilityLabel={`Done: ${title}`}
      hitSlop={(sizes.touchTarget - sizes.row.tick) / 2}
      onPress={() => onTick(!done)}
    >
      {({ pressed }) => (
        <RingTick size={sizes.row.tick} line={lines.stroke} ink={ink} pressed={pressed} />
      )}
    </Pressable>
  );
}

function FoldControl({
  title,
  under: { count, folded, onFold },
}: {
  title: string;
  under: RowUnder;
}) {
  const items = count === 1 ? "the item" : `the ${count} items`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${folded ? "Show" : "Hide"} ${items} in ${title}`}
      aria-expanded={!folded}
      onPress={onFold}
      style={styles.fold}
    >
      {folded ? <Text style={text.label}>{count}</Text> : null}
      <View style={folded ? styles.foldedChevron : null}>
        <Picture picture="down" size={sizes.mark.small} colour={colours.label} />
      </View>
    </Pressable>
  );
}

function byMouse(event: PointerEvent): boolean {
  return event.nativeEvent.pointerType === "mouse";
}

function withDetails(
  label: string,
  space: Pick<Space, "kind" | "name" | "colour"> | undefined,
  details: readonly RowDetail[],
): string {
  const named = space ? [spaceName(space)] : [];
  return [label, ...named, ...details.map(({ text: said }) => said)].join(", ");
}

function spaceName(space: Pick<Space, "kind" | "name">): string {
  return space.kind === SpaceKind.INBOX ? "Inbox" : space.name;
}

const stays: RowGestures = {
  lifted: () => {},
  dragged: () => {},
  dropped: () => {},
  cancelled: () => {},
};

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.medium,
    paddingVertical: spacing.small,
  },
  held: { backgroundColor: colours.surface, zIndex: 1 },
  hidden: { opacity: 0 },
  tick: {
    width: sizes.row.tick,
    height: sizes.row.tick,
    borderRadius: radii.round,
    borderWidth: lines.stroke,
    borderColor: colours.faint,
  },
  mark: { width: sizes.row.tick, alignItems: "center" },
  amount: { ...text.entry, fontVariant: ["tabular-nums"] },
  lines: { flex: 1 },
  secondLine: { flexDirection: "row", alignItems: "center" },
  space: { flexShrink: 1 },
  details: { flexGrow: 1, flexShrink: 1 },
  fold: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: spacing.extraSmall,
    minWidth: sizes.touchTarget,
    height: sizes.touchTarget,
    marginVertical: -spacing.small,
  },
  foldedChevron: { transform: [{ rotate: "-90deg" }] },
});
