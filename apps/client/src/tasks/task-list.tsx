import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import type { Member } from "@foyer/shared/gen/foyer/member/v1/member_pb";
import type { Space } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useRef, useState, useSyncExternalStore } from "react";
import { StyleSheet, Text, View } from "react-native";
import { LandsHere } from "../capture/landings";
import { useCarrying } from "../cards/space-tray";
import { feel } from "../design/motion";
import { text } from "../design/styles";
import { colours, sizes, spacing } from "../design/tokens";
import { memberColour } from "../people/members";
import { useHousehold } from "../shell/household";
import { useToday } from "../shell/today";
import { foldedBy, onFoldsChanged, toggleFold } from "./folds";
import { ChangeSheet, type Changing } from "./item-sheets";
import { dropAfter, type LaidOutRow, stepAfter } from "./list-moves";
import { ListRow, type RowMoving } from "./list-row";
import { rowDetails } from "./row-details";
import type { Point } from "./row-gestures";
import { shownTree } from "./task-lists";

/** A list named by its heading, of tasks and the items under them as rows, or `empty`. Items under
 *  an item fold away, as this device remembers. Given `spaces`, rows name their space, and in a
 *  list of one `day` leave its date out. A row's second line and space change it on a sheet. */
export function TaskList({
  heading,
  headingShown = true,
  tasks,
  empty = "No tasks",
  spaces,
  day,
  ticked,
  members,
  onOpenTask,
  onTick,
  onMove,
  carries = false,
  onHolding,
}: {
  heading: string;
  /** Whether the heading is shown, or only names the list for screen readers. */
  headingShown?: boolean;
  tasks: { item: Item; depth: number }[];
  empty?: string;
  spaces?: readonly Space[];
  /** The day the list is of, such as Today's. */
  day?: string;
  /** The tasks that are done, each with the id of the member who ticked it. */
  ticked: ReadonlyMap<string, string>;
  members: readonly Member[];
  onOpenTask: (itemId: string) => void;
  onTick: (itemId: string, done: boolean) => void;
  /** Lets a row held and dragged, or moved by a screen reader, move among the rows beside it: to
   *  just after `after`, one of them, or first when null. */
  onMove?: (itemId: string, after: string | null) => void;
  /** Lets a row held be carried to the spaces' cards, to move its item to another space. */
  carries?: boolean;
  /** Called when a row is picked up, and again when it's let go. */
  onHolding?: (holding: boolean) => void;
}) {
  const { member, state } = useHousehold();
  const folded = useSyncExternalStore(onFoldsChanged, () => foldedBy(member.id));
  const [held, setHeld] = useState<{ id: string; by: number; away: boolean } | null>(null);
  const [settling, setSettling] = useState<string | null>(null);
  const [changing, setChanging] = useState<{ itemId: string; what: Changing } | null>(null);
  const pickedUp = useRef<Point>({ x: 0, y: 0 });
  const laidOut = useRef(new Map<string, { y: number; height: number }>());
  const carrying = useCarrying();
  const carry = carries ? carrying : null;
  const today = useToday();
  const spaceOf = (item: Item) => spaces?.find(({ id }) => id === item.spaceId);
  const tickedIn = (itemId: string) => {
    const by = ticked.get(itemId);
    if (by === undefined) return null;
    return by === "" ? colours.black : memberColour(by, members);
  };
  const fold = (itemId: string) => toggleFold(member.id, itemId, state.items.values());
  const changed = changing ? state.items.get(changing.itemId) : undefined;
  const stopChanging = () => setChanging(null);
  const rows = shownTree(tasks, folded);
  const carriedId = held?.id ?? settling;
  const heldAt = carriedId === null ? -1 : rows.findIndex(({ item }) => item.id === carriedId);
  const heldDepth = rows[heldAt]?.depth ?? 0;
  const underHeld = (index: number) =>
    heldAt >= 0 &&
    index > heldAt &&
    rows.slice(heldAt + 1, index + 1).every(({ depth }) => depth > heldDepth);
  const placed = (): LaidOutRow[] =>
    rows.map(({ item, depth }) => ({
      id: item.id,
      depth,
      ...(laidOut.current.get(item.id) ?? { y: 0, height: 0 }),
    }));
  const letGo = () => {
    setHeld(null);
    onHolding?.(false);
  };
  const moving = (
    item: Item,
    depth: number,
    index: number,
    move?: (itemId: string, after: string | null) => void,
  ): RowMoving => {
    const id = item.id;
    const stepped = (step: "up" | "down") => {
      if (!move) return undefined;
      const after = stepAfter(
        rows.map((row) => ({ id: row.item.id, depth: row.depth })),
        id,
        step,
      );
      return after === undefined ? undefined : () => move(id, after);
    };
    const isHeld = held?.id === id;
    const under = underHeld(index);
    return {
      held: isHeld && !carry,
      hidden: (carry !== null && (isHeld || settling === id)) || (under && (held?.away ?? true)),
      by: held && (isHeld || under) ? held.by : 0,
      gestures: {
        lifted: (at, row) => {
          pickedUp.current = at;
          feel("lift");
          setHeld({ id, by: 0, away: false });
          onHolding?.(true);
          const indent = depth * sizes.row.indent;
          carry?.lift({
            item,
            look: (
              <ListRow
                item={item}
                depth={0}
                details={rowDetails(item, { today, day })}
                space={spaceOf(item)}
                ticked={tickedIn(id)}
                onTick={() => {}}
                onOpen={() => {}}
              />
            ),
            row: { ...row, left: row.left + indent, width: row.width - indent },
            from: at,
            onSettled: () => setSettling((was) => (was === id ? null : was)),
          });
        },
        dragged: (at) => {
          const away = carry?.move(at) ?? false;
          setHeld({ id, by: at.y - pickedUp.current.y, away });
        },
        dropped: (at) => {
          if (carry) setSettling(id);
          const dealtWith = carry?.drop(at) ?? false;
          const after = dealtWith ? undefined : dropAfter(placed(), id, at.y - pickedUp.current.y);
          letGo();
          if (after !== undefined) move?.(id, after);
        },
        cancelled: () => {
          if (carry) setSettling(id);
          carry?.cancel();
          letGo();
        },
      },
      onMoveUp: stepped("up"),
      onMoveDown: stepped("down"),
    };
  };
  return (
    <View style={styles.list} accessibilityRole="list" accessibilityLabel={heading}>
      {headingShown ? (
        <Text style={styles.heading} accessibilityRole="header">
          {heading}
        </Text>
      ) : null}
      {tasks.length === 0 ? <Text style={styles.line}>{empty}</Text> : null}
      {rows.map(({ item, depth, under }, index) => (
        <LandsHere
          key={item.id}
          itemId={item.id}
          wash={memberColour(item.createdBy, members)}
          gap={rowGap}
          above={held?.id === item.id}
          onLayout={({ nativeEvent: { layout } }) => laidOut.current.set(item.id, layout)}
        >
          <ListRow
            item={item}
            depth={depth}
            details={rowDetails(item, { today, day })}
            space={spaceOf(item)}
            ticked={tickedIn(item.id)}
            under={
              under === 0
                ? undefined
                : { count: under, folded: folded.has(item.id), onFold: () => fold(item.id) }
            }
            moving={onMove || carry ? moving(item, depth, index, onMove) : undefined}
            onTick={(done) => onTick(item.id, done)}
            onOpen={() => onOpenTask(item.id)}
            onChange={
              item.kind === ItemKind.NOTE
                ? undefined
                : (what) => setChanging({ itemId: item.id, what })
            }
          />
        </LandsHere>
      ))}
      {changing && changed ? (
        <ChangeSheet
          item={changed}
          changing={changing.what}
          onClose={stopChanging}
          onDeleted={stopChanging}
        />
      ) : null}
    </View>
  );
}

const rowGap = spacing.extraSmall;

const styles = StyleSheet.create({
  list: { gap: rowGap, marginBottom: spacing.medium },
  heading: text.heading,
  line: text.detail,
});
