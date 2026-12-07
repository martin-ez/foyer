import { limitItemTitle } from "@foyer/shared";
import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Button } from "../design/buttons";
import { Field } from "../design/field";
import { text } from "../design/styles";
import { spacing } from "../design/tokens";
import type { HouseholdSync, ItemsUnderDeleted, SyncState } from "../sync/household-sync";
import { canMoveTo, itemsUnder } from "./task-lists";

/** Where a task sits among others: the task it's under, which can be opened, with a way to take it
 *  out, a way to add a task under it, and a search for another task to put it under, in a space
 *  the household lets it move to with what's under it. */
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
  const [newTitle, setNewTitle] = useState("");
  const blocked = sync.titleProblem(newTitle) !== null;
  const add = () => {
    if (blocked) return;
    sync.addTaskUnder(task.id, newTitle);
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
      <PutUnderTask
        item={task}
        state={state}
        sync={sync}
        label="Put it under another task"
        canGoIn={(spaceId) => canMoveTo(task, spaceId, state.items, state.spaces)}
      />
    </View>
  );
}

/** Where a note sits among other items: the item it's under, which can be opened, with a way to
 *  take it out, and a search for a task or note to put it under, in a space the household lets it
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
      <PutUnderTask
        item={note}
        state={state}
        sync={sync}
        label="Put it under a task or note"
        canGoIn={(spaceId) => canMoveTo(note, spaceId, state.items, state.spaces)}
      />
    </View>
  );
}

/** Whether an event is an occurrence of a repeating series, which moves to another space only with
 *  its series, in Google Calendar. */
export function repeats(event: Item): boolean {
  return event.seriesId !== "";
}

/** Where an event sits among tasks: the task it's under, which can be opened, with a way to take
 *  it out, and a search for a task to put it under, in its own space or one with a Google
 *  calendar, where an event can go. */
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
      <PutUnderTask
        item={event}
        state={state}
        sync={sync}
        label="Put it under a task"
        canGoIn={(spaceId) => canMoveTo(event, spaceId, state.items, state.spaces)}
      />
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
      <Text style={styles.line}>Under “{parent.title}”</Text>
      <Button
        title="Open it"
        accessibilityLabel={`Open “${parent.title}”`}
        onPress={() => onOpenTask(parent.id)}
      />
      <Button
        title="Take it out"
        accessibilityLabel={`Take it out of “${parent.title}”`}
        onPress={() => sync.putUnder(item.id, null)}
      />
    </View>
  );
}

function PutUnderTask({
  item,
  state,
  sync,
  label,
  canGoIn = () => true,
}: {
  item: Item;
  state: SyncState;
  sync: HouseholdSync;
  label: string;
  canGoIn?: (spaceId: string) => boolean;
}) {
  const [search, setSearch] = useState("");
  const excluded = new Set([item.id, item.parentId, ...itemsUnder(item.id, state.items.values())]);
  const wanted = search.trim().toLowerCase();
  const matches =
    wanted === ""
      ? []
      : [...state.items.values()]
          .filter(
            (task) =>
              (task.kind === ItemKind.TASK || task.kind === ItemKind.NOTE) &&
              !excluded.has(task.id) &&
              state.spaces.some(({ id }) => id === task.spaceId) &&
              canGoIn(task.spaceId) &&
              task.title.toLowerCase().includes(wanted),
          )
          .slice(0, 5);

  return (
    <>
      <Field
        label={label}
        labelHidden
        value={search}
        onChangeText={setSearch}
        placeholder={label}
      />
      {matches.map((task) => {
        const elsewhere =
          task.spaceId !== item.spaceId ? ` in ${spaceName(state, task.spaceId)}` : "";
        return (
          <Button
            key={task.id}
            title={`Put under “${task.title}”${elsewhere}`}
            onPress={() => {
              sync.putUnder(item.id, task.id);
              setSearch("");
            }}
          />
        );
      })}
    </>
  );
}

/** Deletes a task or a note after asking, at once when it's `asked` already, as from a menu. One
 *  with items under it asks what becomes of them: deleted too, moved up to its own parent, or
 *  moved to the top of its space. Keeping it goes back to its button, or calls `onKept`. */
export function DeleteTask({
  task,
  state,
  sync,
  asked = false,
  onDeleted,
  onKept,
}: {
  task: Item;
  state: SyncState;
  sync: HouseholdSync;
  asked?: boolean;
  onDeleted: () => void;
  onKept?: () => void;
}) {
  const [asking, setAsking] = useState(asked);
  const under = [...state.items.values()].filter(({ parentId }) => parentId === task.id).length;
  const parent = task.parentId ? state.items.get(task.parentId) : undefined;
  const remove = (what: ItemsUnderDeleted) => {
    sync.deleteTask(task.id, what);
    onDeleted();
  };
  const noun = task.kind === ItemKind.NOTE ? "note" : "task";
  if (!asking) return <Button title={`Delete ${noun}`} onPress={() => setAsking(true)} />;

  return (
    <View style={styles.row}>
      {under === 0 ? (
        <>
          <Text style={styles.line}>
            {noun === "note"
              ? "Delete this note and its pages?"
              : "Delete this task and its stickers?"}
          </Text>
          <Button title="Delete" look="ink" onPress={() => remove("delete")} />
        </>
      ) : (
        <>
          <Text style={styles.line}>
            Delete this {noun}? It has {under === 1 ? "an item" : `${under} items`} under it.
          </Text>
          <Button title="Delete them too" look="ink" onPress={() => remove("delete")} />
          {parent ? (
            <Button title={`Move them up to “${parent.title}”`} onPress={() => remove("move-up")} />
          ) : null}
          <Button
            title={`Move them to the top of ${spaceName(state, task.spaceId)}`}
            onPress={() => remove("to-top")}
          />
        </>
      )}
      <Button title="Keep it" onPress={onKept ?? (() => setAsking(false))} />
    </View>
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
