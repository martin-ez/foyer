import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import type { Member } from "@foyer/shared/gen/foyer/member/v1/member_pb";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { sheet, text } from "../design/styles";
import { colours, sizes, spacing } from "../design/tokens";
import { localToday } from "../page/calendar-date";
import { memberColour } from "../people/members";
import type { SyncState } from "../sync/household-sync";
import { Checkbox } from "./checkbox";
import { dropAfter, type LaidOutRow, stepAfter } from "./list-moves";
import { ListRow, type RowMoving } from "./list-row";
import { rowDetails } from "./row-details";
import { shownTree, spaceTree, todayList, whoTicked } from "./task-lists";

/** The member's tasks, and the events under them, as lists: the Inbox, Today, then each other
 *  space. Tasks can be ticked, and tapping a title opens it. Done tasks are left out unless
 *  `showDone` is on, and always from Today. */
export function TasksPanel({
  state,
  showDone,
  onShowDone,
  onOpenTask,
  onTick,
}: {
  state: SyncState;
  showDone: boolean;
  onShowDone: (showDone: boolean) => void;
  onOpenTask: (itemId: string) => void;
  /** Called when a task's checkbox is tapped, with whether the task should now be done. */
  onTick: (itemId: string, done: boolean) => void;
}) {
  const items = [...state.items.values()];
  const ticked = whoTicked(state.items, state.completions.values());
  const done = new Set(ticked.keys());
  const today = todayList(localToday(), state.spaces, items, done);
  const listOf = (spaceId: string) =>
    spaceTree(spaceId, items).filter(({ item }) => showDone || !done.has(item.id));
  const [inbox, ...others] = state.spaces;
  const list = { ticked, members: state.members, onOpenTask, onTick };

  return (
    <View style={styles.panel}>
      <ScrollView>
        <View style={styles.list}>
          <Checkbox checked={showDone} label="Show done" onChange={onShowDone}>
            <Text style={styles.line}>Show done</Text>
          </Checkbox>
        </View>
        {inbox ? <TaskList heading={nameOf(inbox)} tasks={listOf(inbox.id)} {...list} /> : null}
        <TaskList
          heading="Today"
          tasks={today.map((item) => ({ item, depth: 0 }))}
          spaces={state.spaces}
          inToday
          {...list}
        />
        {others.map((space) => (
          <TaskList key={space.id} heading={nameOf(space)} tasks={listOf(space.id)} {...list} />
        ))}
      </ScrollView>
    </View>
  );
}

/** A list named by its heading, of tasks and the items under them as rows, with what it says when
 *  it's `empty`. Items under an item fold away. Given their `spaces`, rows name their space, and
 *  `inToday` they leave today's date out. Given `onMove`, a row held and dragged up or down, or
 *  moved by a screen reader, moves among the rows beside it, under the same item. */
export function TaskList({
  heading,
  headingShown = true,
  tasks,
  empty = "No tasks",
  spaces,
  inToday = false,
  ticked,
  members,
  onOpenTask,
  onTick,
  onMove,
  onHolding,
}: {
  heading: string;
  /** Whether the heading is shown, or only names the list for screen readers. */
  headingShown?: boolean;
  tasks: { item: Item; depth: number }[];
  empty?: string;
  spaces?: readonly Space[];
  inToday?: boolean;
  /** The tasks that are done, each with the id of the member who ticked it. */
  ticked: ReadonlyMap<string, string>;
  members: readonly Member[];
  onOpenTask: (itemId: string) => void;
  onTick: (itemId: string, done: boolean) => void;
  /** Moves an item to just after `after`, one of the items beside it, or first when null. */
  onMove?: (itemId: string, after: string | null) => void;
  /** Called when a row is picked up, and again when it's let go. */
  onHolding?: (holding: boolean) => void;
}) {
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  const [held, setHeld] = useState<{ id: string; by: number } | null>(null);
  const laidOut = useRef(new Map<string, { y: number; height: number }>());
  const today = localToday();
  const spaceOf = (item: Item) => spaces?.find(({ id }) => id === item.spaceId);
  const tickedIn = (itemId: string) => {
    const by = ticked.get(itemId);
    if (by === undefined) return null;
    return by === "" ? colours.black : memberColour(by, members);
  };
  const fold = (itemId: string) =>
    setFolded((was) => {
      const now = new Set(was);
      if (!now.delete(itemId)) now.add(itemId);
      return now;
    });
  const rows = shownTree(tasks, folded);
  const heldAt = held ? rows.findIndex(({ item }) => item.id === held.id) : -1;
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
    id: string,
    index: number,
    move: (itemId: string, after: string | null) => void,
  ): RowMoving => {
    const stepped = (step: "up" | "down") => {
      const after = stepAfter(
        rows.map(({ item, depth }) => ({ id: item.id, depth })),
        id,
        step,
      );
      return after === undefined ? undefined : () => move(id, after);
    };
    return {
      held: held?.id === id,
      by: held && (held.id === id || underHeld(index)) ? held.by : 0,
      gestures: {
        lifted: () => {
          setHeld({ id, by: 0 });
          onHolding?.(true);
        },
        dragged: (by) => setHeld({ id, by }),
        dropped: (by) => {
          const after = dropAfter(placed(), id, by);
          letGo();
          if (after !== undefined) move(id, after);
        },
        cancelled: letGo,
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
        <ListRow
          key={item.id}
          item={item}
          depth={depth}
          details={rowDetails(item, { today, inToday })}
          space={spaceOf(item)}
          ticked={tickedIn(item.id)}
          under={
            under === 0
              ? undefined
              : { count: under, folded: folded.has(item.id), onFold: () => fold(item.id) }
          }
          moving={onMove ? moving(item.id, index, onMove) : undefined}
          onLayout={({ nativeEvent: { layout } }) => laidOut.current.set(item.id, layout)}
          onTick={(done) => onTick(item.id, done)}
          onOpen={() => onOpenTask(item.id)}
        />
      ))}
    </View>
  );
}

function nameOf(space: Space): string {
  return space.kind === SpaceKind.INBOX ? "Inbox" : space.name;
}

const styles = StyleSheet.create({
  panel: {
    ...sheet,
    position: "absolute",
    top: spacing.small,
    right: spacing.medium,
    width: sizes.panel,
    maxHeight: "80%",
    padding: spacing.medium,
  },
  list: { gap: spacing.extraSmall, marginBottom: spacing.medium },
  heading: text.heading,
  line: text.detail,
});
