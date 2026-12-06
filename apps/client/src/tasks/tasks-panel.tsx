import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import type { Member } from "@foyer/shared/gen/foyer/member/v1/member_pb";
import { type Space, SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { sheet, text } from "../design/styles";
import { colours, sizes, spacing } from "../design/tokens";
import { localToday } from "../page/calendar-date";
import { memberColour } from "../people/members";
import type { SyncState } from "../sync/household-sync";
import { Checkbox } from "./checkbox";
import { ListRow } from "./list-row";
import { rowDetails } from "./row-details";
import { shownTree, spaceTree, todayList, whoTicked } from "./task-lists";

/** The member's tasks, and the events under them, as lists: the Inbox, Today, then each other space,
 *  or only one space's, or Today, when `only` says so. Tasks can be ticked, and tapping a title
 *  opens it. Done tasks are left out unless `showDone` is on, and always from Today. */
export function TasksPanel({
  state,
  only,
  showDone,
  onShowDone,
  onOpenTask,
  onTick,
}: {
  state: SyncState;
  only?: { spaceId: string } | "today";
  showDone: boolean;
  onShowDone: (showDone: boolean) => void;
  onOpenTask: (itemId: string) => void;
  /** Called when a task's checkbox is tapped, with whether the task should now be done. */
  onTick: (itemId: string, done: boolean) => void;
}) {
  const items = [...state.items.values()];
  const stickers = [...state.stickers.values()];
  const ticked = whoTicked(state.items, state.completions.values());
  const done = new Set(ticked.keys());
  const spaces =
    only === undefined
      ? state.spaces
      : only === "today"
        ? []
        : state.spaces.filter(({ id }) => id === only.spaceId);
  const today = todayList(localToday(), state.spaces, items, stickers, done);
  const listOf = (spaceId: string) =>
    spaceTree(spaceId, items, stickers).filter(({ item }) => showDone || !done.has(item.id));
  const [inbox, ...others] = spaces;
  const list = { ticked, members: state.members, onOpenTask, onTick };

  return (
    <View style={styles.panel}>
      <ScrollView>
        {only === "today" ? null : (
          <View style={styles.list}>
            <Checkbox checked={showDone} label="Show done" onChange={onShowDone}>
              <Text style={styles.line}>Show done</Text>
            </Checkbox>
          </View>
        )}
        {inbox ? <TaskList heading={nameOf(inbox)} tasks={listOf(inbox.id)} {...list} /> : null}
        {only === undefined || only === "today" ? (
          <TaskList
            heading="Today"
            tasks={today.map((item) => ({ item, depth: 0 }))}
            spaces={state.spaces}
            inToday
            {...list}
          />
        ) : null}
        {others.map((space) => (
          <TaskList key={space.id} heading={nameOf(space)} tasks={listOf(space.id)} {...list} />
        ))}
      </ScrollView>
    </View>
  );
}

/** A list of tasks, and the events and notes under them, named by its heading, each a row
 *  indented by its depth, with what it says when it's `empty`. Tasks can be ticked, tapping a row
 *  opens it, and the items under an item can be folded away. Where items from several spaces
 *  meet, given their `spaces`, each names its space beside the space's tab. In Today, rows leave
 *  today's date out. */
export function TaskList({
  heading,
  tasks,
  empty = "No tasks",
  spaces,
  inToday = false,
  ticked,
  members,
  onOpenTask,
  onTick,
}: {
  heading: string;
  tasks: { item: Item; depth: number }[];
  empty?: string;
  spaces?: readonly Space[];
  inToday?: boolean;
  /** The tasks that are done, each with the id of the member who ticked it. */
  ticked: ReadonlyMap<string, string>;
  members: readonly Member[];
  onOpenTask: (itemId: string) => void;
  onTick: (itemId: string, done: boolean) => void;
}) {
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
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
  return (
    <View style={styles.list} accessibilityRole="list" accessibilityLabel={heading}>
      <Text style={styles.heading} accessibilityRole="header">
        {heading}
      </Text>
      {tasks.length === 0 ? <Text style={styles.line}>{empty}</Text> : null}
      {shownTree(tasks, folded).map(({ item, depth, under }) => (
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
