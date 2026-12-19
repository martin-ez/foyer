import { limitItemTitle } from "@foyer/shared";
import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { timeOf } from "../calendar/events";
import { Button } from "../design/buttons";
import { Field } from "../design/field";
import { text } from "../design/styles";
import { spacing } from "../design/tokens";
import { titleOf } from "../notebook/notes";
import { localToday } from "../page/calendar-date";
import { useHousehold } from "../shell/household";
import { Question } from "../shell/question";
import type { HouseholdSync, ItemsUnderDeleted, SyncState } from "../sync/household-sync";
import { unfold } from "./folds";
import { shortDay } from "./row-details";
import { canMoveTo, parentsFor } from "./task-lists";

/** Where a task sits among other items: the item it's under, which can be opened, with a way to
 *  take it out, a way to add a task under it, which unfolds it in lists, and a search for another
 *  item to put it under, in a space the household lets it move to with what's under it. */
export function TaskNesting({
  task,
  state,
  sync,
  onOpenTask,
}: {
  task: Item;
  state: SyncState;
  sync: HouseholdSync;
  onOpenTask: (itemId: string) => void;
}) {
  const { member } = useHousehold();
  const [newTitle, setNewTitle] = useState("");
  const blocked = sync.titleProblem(newTitle) !== null;
  const add = () => {
    if (blocked) return;
    sync.addTaskUnder(task.id, newTitle);
    unfold(member.id, task.id, state.items);
    setNewTitle("");
  };

  return (
    <View style={styles.section}>
      <ParentOf item={task} state={state} sync={sync} onOpenTask={onOpenTask} />
      <View style={styles.row}>
        <Field
          label="New task under it"
          labelHidden
          style={styles.grow}
          value={newTitle}
          onChangeText={(text) => setNewTitle(limitItemTitle(text))}
          onSubmitEditing={add}
          placeholder="New task under it"
        />
        <Button title="Add under it" disabled={blocked} onPress={add} />
      </View>
      <PutUnder item={task} state={state} sync={sync} />
    </View>
  );
}

/** Where a note sits among other items: the item it's under, which can be opened, with a way to
 *  take it out, and a search for another item to put it under, in a space the household lets it
 *  move to with what's under it. */
export function NoteNesting({
  note,
  state,
  sync,
  onOpenItem,
}: {
  note: Item;
  state: SyncState;
  sync: HouseholdSync;
  onOpenItem: (itemId: string) => void;
}) {
  return (
    <View style={styles.section}>
      <ParentOf item={note} state={state} sync={sync} onOpenTask={onOpenItem} />
      <PutUnder item={note} state={state} sync={sync} />
    </View>
  );
}

/** Whether an event is an occurrence of a repeating series, which moves to another space only with
 *  its series, in Google Calendar. */
export function repeats(event: Item): boolean {
  return event.seriesId !== "";
}

/** Where an event sits among other items: the item it's under, which can be opened, with a way to
 *  take it out, and a search for another item to put it under, in its own space or one with a
 *  Google calendar, where an event can go. */
export function EventNesting({
  event,
  state,
  sync,
  onOpenTask,
}: {
  event: Item;
  state: SyncState;
  sync: HouseholdSync;
  onOpenTask: (itemId: string) => void;
}) {
  return (
    <View style={styles.section}>
      <ParentOf item={event} state={state} sync={sync} onOpenTask={onOpenTask} />
      <PutUnder item={event} state={state} sync={sync} />
    </View>
  );
}

function ParentOf({
  item,
  state,
  sync,
  onOpenTask,
}: {
  item: Item;
  state: SyncState;
  sync: HouseholdSync;
  onOpenTask: (itemId: string) => void;
}) {
  const parent = item.parentId ? state.items.get(item.parentId) : undefined;
  if (!parent) return null;
  return (
    <View style={styles.row}>
      <Text style={styles.line}>Under “{titleOf(parent)}”</Text>
      <Button
        title="Open it"
        accessibilityLabel={`Open “${titleOf(parent)}”`}
        onPress={() => onOpenTask(parent.id)}
      />
      <Button
        title="Take it out"
        accessibilityLabel={`Take it out of “${titleOf(parent)}”`}
        onPress={() => sync.putUnder(item.id, null)}
      />
    </View>
  );
}

function PutUnder({ item, state, sync }: { item: Item; state: SyncState; sync: HouseholdSync }) {
  const { member } = useHousehold();
  const [search, setSearch] = useState("");
  const matches = parentsFor(item, search, state, (spaceId) =>
    canMoveTo(item, spaceId, state.items, state.spaces),
  );
  const label = "Put it under another item";

  return (
    <>
      <Field
        label={label}
        labelHidden
        value={search}
        onChangeText={setSearch}
        placeholder={label}
      />
      {matches.map((parent) => {
        const time = timeOf(parent);
        const on = time
          ? ` on ${shortDay(time.allDay ? time.startsOn : localToday(new Date(time.startsAt)))}`
          : "";
        const elsewhere =
          parent.spaceId !== item.spaceId ? ` in ${spaceName(state, parent.spaceId)}` : "";
        return (
          <Button
            key={parent.id}
            title={`Put under “${titleOf(parent)}”${on}${elsewhere}`}
            onPress={() => {
              sync.putUnder(item.id, parent.id);
              unfold(member.id, parent.id, state.items);
              setSearch("");
            }}
          />
        );
      })}
    </>
  );
}

/** Deletes a task or a note after asking, on a sheet. One with items under it asks what becomes of
 *  them: deleted too, moved up to its own parent, or moved to the top of its space. */
export function DeleteTask({
  task,
  state,
  sync,
  onDeleted,
}: {
  task: Item;
  state: SyncState;
  sync: HouseholdSync;
  onDeleted: () => void;
}) {
  const [asking, setAsking] = useState(false);
  const noun = task.kind === ItemKind.NOTE ? "note" : "task";
  return (
    <>
      <Button title={`Delete ${noun}`} onPress={() => setAsking(true)} />
      {asking ? (
        <DeleteQuestion
          task={task}
          state={state}
          sync={sync}
          onDeleted={onDeleted}
          onKept={() => setAsking(false)}
        />
      ) : null}
    </>
  );
}

/** Asks on a sheet whether to delete a task or a note, and what becomes of the items under it, as
 *  `DeleteTask` does, for what asks it elsewhere, such as a note's menu. Items moved up to its
 *  parent unfold it in lists. */
export function DeleteQuestion({
  task,
  state,
  sync,
  onDeleted,
  onKept,
}: {
  task: Item;
  state: SyncState;
  sync: HouseholdSync;
  onDeleted: () => void;
  onKept: () => void;
}) {
  const { member } = useHousehold();
  const under = [...state.items.values()].filter(({ parentId }) => parentId === task.id).length;
  const parent = task.parentId ? state.items.get(task.parentId) : undefined;
  const remove = (what: ItemsUnderDeleted) => {
    sync.deleteTask(task.id, what);
    if (what === "move-up" && parent) unfold(member.id, parent.id, state.items);
    onDeleted();
  };
  const noun = task.kind === ItemKind.NOTE ? "note" : "task";
  const keep = { title: "Keep it", onPress: onKept };

  return under === 0 ? (
    <Question
      question={`Delete “${titleOf(task)}”?`}
      detail={noun === "note" ? "Its pages go with it." : "Its stickers go with it."}
      keep={keep}
      go={{ title: "Delete", onPress: () => remove("delete") }}
    />
  ) : (
    <Question
      question={`Delete “${titleOf(task)}”?`}
      detail={`It has ${under === 1 ? "an item" : `${under} items`} under it.`}
      keep={keep}
      others={[
        ...(parent
          ? [{ title: `Move them up to “${titleOf(parent)}”`, onPress: () => remove("move-up") }]
          : []),
        {
          title: `Move them to the top of ${spaceName(state, task.spaceId)}`,
          onPress: () => remove("to-top"),
        },
      ]}
      go={{ title: "Delete them too", onPress: () => remove("delete") }}
    />
  );
}

function spaceName(state: SyncState, spaceId: string): string {
  const space = state.spaces.find(({ id }) => id === spaceId);
  if (!space) return "its space";
  return space.kind === SpaceKind.INBOX ? "the Inbox" : space.name;
}

const styles = StyleSheet.create({
  section: { gap: spacing.small },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.small },
  line: text.detail,
  grow: { flex: 1, minWidth: 120 },
});
