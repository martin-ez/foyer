import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import {
  type AccessibilityActionEvent,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewProps,
} from "react-native";
import { NotePicture, Picture } from "../design/pictures";
import { lifted, text, textState } from "../design/styles";
import { colours, liftedHold, lines, radii, sizes, spacing } from "../design/tokens";
import { SpaceName } from "../spaces/space-tab";
import type { RowDetail } from "./row-details";
import { useRowDrag } from "./row-drag";
import { holdToLift, type RowGestures } from "./row-gestures";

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

/** An item as a row in a list, indented by its depth: its tick, ticket or page, its title and its
 *  second line, after its `space` where spaces meet. A ticked task is crossed out in `ticked`, the
 *  colour of whoever ticked it. Tapping the row opens it, and `moving` lets it be held and moved. */
export function ListRow({
  item,
  depth,
  details,
  space,
  ticked,
  under,
  moving,
  onLayout,
  onTick,
  onOpen,
}: {
  item: Item;
  depth: number;
  details: readonly RowDetail[];
  space?: Pick<Space, "kind" | "name" | "colour">;
  /** The colour of whoever ticked the task, or null while it's open. */
  ticked: string | null;
  under?: RowUnder;
  moving?: RowMoving;
  onLayout?: ViewProps["onLayout"];
  onTick: (done: boolean) => void;
  onOpen: () => void;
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
  const shifted = moving?.held
    ? [
        styles.held,
        {
          transform: [
            { translateY: moving.by - liftedHold.raise },
            { rotate: `${liftedHold.turn}deg` },
            { scale: liftedHold.scale },
          ],
        },
      ]
    : moving?.by
      ? { transform: [{ translateY: moving.by }] }
      : null;
  const hidden = moving?.hidden ? styles.hidden : null;
  const label =
    item.kind === ItemKind.EVENT
      ? `Event: ${item.title}`
      : item.kind === ItemKind.NOTE
        ? `Note: ${item.title}`
        : undefined;
  const strike = ticked === null ? null : [textState.done, { textDecorationColor: ticked }];
  return (
    <View
      role="listitem"
      {...drag}
      onLayout={onLayout}
      style={[styles.row, { paddingLeft: depth * sizes.row.indent }, shifted, hidden]}
    >
      {item.kind === ItemKind.TASK ? (
        <RoundTick title={item.title} ticked={ticked} onTick={onTick} />
      ) : (
        <KindMark kind={item.kind} />
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label === undefined ? undefined : withDetails(label, space, details)}
        accessibilityActions={actions.length > 0 ? actions : undefined}
        onAccessibilityAction={act}
        onPress={onOpen}
        onLongPress={moving && Platform.OS !== "web" ? () => {} : undefined}
        delayLongPress={holdToLift}
        style={styles.lines}
      >
        <Text style={[text.entry, strike]}>{item.title}</Text>
        <SecondLine space={space} details={details} />
      </Pressable>
      {under ? <FoldControl title={item.title} under={under} /> : null}
    </View>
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
  const parts = details.map(({ text: said, overdue }, index) => (
    <Text key={said} style={overdue ? textState.alert : null}>
      {index > 0 || space ? " · " : ""}
      {said}
    </Text>
  ));
  if (space) return <SpaceName space={space}>{parts}</SpaceName>;
  return parts.length > 0 ? (
    <Text style={text.detail} numberOfLines={numberOfLines}>
      {parts}
    </Text>
  ) : null;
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
  ticked,
  onTick,
}: {
  title: string;
  ticked: string | null;
  onTick: (done: boolean) => void;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      aria-checked={ticked !== null}
      accessibilityLabel={`Done: ${title}`}
      hitSlop={(sizes.touchTarget - sizes.row.tick) / 2}
      onPress={() => onTick(ticked === null)}
      style={styles.tick}
    >
      {ticked === null ? null : (
        <View style={styles.tickMark}>
          <Picture picture="tick" size={sizes.row.tick} colour={ticked} />
        </View>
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

function withDetails(
  label: string,
  space: Pick<Space, "kind" | "name" | "colour"> | undefined,
  details: readonly RowDetail[],
): string {
  const named = space ? [space.kind === SpaceKind.INBOX ? "Inbox" : space.name] : [];
  return [label, ...named, ...details.map(({ text: said }) => said)].join(", ");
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
  held: { ...lifted, backgroundColor: colours.surface, zIndex: 1 },
  hidden: { opacity: 0 },
  tick: {
    width: sizes.row.tick,
    height: sizes.row.tick,
    borderRadius: radii.round,
    borderWidth: lines.stroke,
    borderColor: colours.faint,
  },
  tickMark: { position: "absolute", top: -lines.stroke, left: -lines.stroke },
  mark: { width: sizes.row.tick, alignItems: "center" },
  lines: { flex: 1 },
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
