import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { NotePicture, Picture } from "../design/pictures";
import { text, textState } from "../design/styles";
import { colours, lines, radii, sizes, spacing } from "../design/tokens";
import { SpaceName } from "../spaces/space-tab";
import type { RowDetail } from "./row-details";

/** The items under an item in a list: how many there are, whether they're folded away, and what
 *  folds or unfolds them. */
export type RowUnder = { count: number; folded: boolean; onFold: () => void };

/** An item as a row in a list, indented by its depth: a task's round tick, an event's ticket or a
 *  note's page, its title, wrapped, and its second line, `details`, after its `space` where items
 *  from several spaces meet. A ticked task is crossed out and ticked in `ticked`, the colour of
 *  whoever ticked it. Tapping the row opens the item, and items with others under it have a
 *  control to fold them away. */
export function ListRow({
  item,
  depth,
  details,
  space,
  ticked,
  under,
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
  onTick: (done: boolean) => void;
  onOpen: () => void;
}) {
  const label =
    item.kind === ItemKind.EVENT
      ? `Event: ${item.title}`
      : item.kind === ItemKind.NOTE
        ? `Note: ${item.title}`
        : undefined;
  const strike = ticked === null ? null : [textState.done, { textDecorationColor: ticked }];
  return (
    <View role="listitem" style={[styles.row, { paddingLeft: depth * sizes.row.indent }]}>
      {item.kind === ItemKind.TASK ? (
        <RoundTick title={item.title} ticked={ticked} onTick={onTick} />
      ) : (
        <View style={styles.mark}>
          {item.kind === ItemKind.EVENT ? (
            <Picture picture="ticket" size={sizes.icon.small} colour={colours.faint} />
          ) : (
            <NotePicture size={sizes.mark.medium} />
          )}
        </View>
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label === undefined ? undefined : withDetails(label, space, details)}
        onPress={onOpen}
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
 *  overdue date in red. Nothing when there's nothing to say. */
export function SecondLine({
  space,
  details,
}: {
  space?: Pick<Space, "kind" | "name" | "colour">;
  details: readonly RowDetail[];
}) {
  const parts = details.map(({ text: said, overdue }, index) => (
    <Text key={said} style={overdue ? textState.alert : null}>
      {index > 0 || space ? " · " : ""}
      {said}
    </Text>
  ));
  if (space) return <SpaceName space={space}>{parts}</SpaceName>;
  return parts.length > 0 ? <Text style={text.detail}>{parts}</Text> : null;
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

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.medium,
    paddingVertical: spacing.small,
  },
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
