import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { todayEvents } from "../calendar/events";
import { EventEditor, spacesWithCalendar } from "../calendar/events-panel";
import { text } from "../design/styles";
import { sizes, spacing } from "../design/tokens";
import { recentNotes } from "../notebook/notes";
import { openNote } from "../notebook/open-note";
import { describeDay, localToday } from "../page/calendar-date";
import { useHousehold } from "../shell/household";
import { TitleRow } from "../shell/title-row";
import { TaskEditor } from "../tasks/task-editor";
import { doneTasks, todayList } from "../tasks/task-lists";
import { TaskList } from "../tasks/tasks-panel";
import { useTick } from "../tasks/ticking";

const notesShown = 5;

/** Today on one screen: its events, the tasks for it, and the notes written most recently, in
 *  spaces that aren't archived. Tasks can be ticked, tapping a task or an event opens it above the
 *  lists, and tapping a note opens it in the Notebook. */
export function OverviewScreen() {
  const { state, sync } = useHousehold();
  const tick = useTick();
  const [openId, setOpenId] = useState<string | null>(null);
  const today = localToday();
  const listed = new Set(state.spaces.map(({ id }) => id));
  const items = [...state.items.values()].filter(({ spaceId }) => listed.has(spaceId));
  const done = doneTasks(state.items, state.completions.values());
  const events = todayEvents(items);
  const tasks = todayList(today, state.spaces, items, state.stickers.values(), done);
  const notes = recentNotes(items, notesShown);
  const open = openId === null ? undefined : state.items.get(openId);
  const asList = (shown: Item[]) => shown.map((item) => ({ item, depth: 0 }));
  const openItem = (itemId: string) => {
    if (state.items.get(itemId)?.kind === ItemKind.NOTE) openNote(itemId);
    else setOpenId(itemId);
  };
  const lists = { done, spaces: state.spaces, onOpenTask: openItem, onTick: tick };

  return (
    <View style={styles.fill}>
      <TitleRow title={`Today, ${describeDay(today)}`} />
      {open?.kind === ItemKind.TASK ? (
        <TaskEditor
          key={open.id}
          task={open}
          done={done.has(open.id)}
          state={state}
          sync={sync}
          onOpenTask={openItem}
          onClose={() => setOpenId(null)}
        />
      ) : open?.kind === ItemKind.EVENT ? (
        <EventEditor
          key={open.id}
          event={open}
          spaces={spacesWithCalendar(state.spaces)}
          onOpenTask={openItem}
          onClose={() => setOpenId(null)}
        />
      ) : null}
      <ScrollView contentContainerStyle={styles.lists}>
        <TaskList heading="Events" tasks={asList(events)} empty="No events today" {...lists} />
        <TaskList heading="Tasks" tasks={asList(tasks)} empty="Nothing to do today" {...lists} />
        <View style={styles.notes} accessibilityRole="list" accessibilityLabel="Recent notes">
          <Text style={styles.heading} accessibilityRole="header">
            Recent notes
          </Text>
          {notes.length === 0 ? <Text style={styles.line}>No notes yet</Text> : null}
          {notes.map((note) => (
            <Pressable
              key={note.id}
              accessibilityRole="button"
              accessibilityLabel={`Open “${note.title}”`}
              onPress={() => openNote(note.id)}
            >
              <Text style={styles.note}>{note.title}</Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  lists: { padding: spacing.medium, maxWidth: sizes.column },
  notes: { gap: spacing.extraSmall, marginBottom: spacing.medium },
  heading: text.heading,
  note: { ...text.entry, paddingVertical: spacing.extraSmall },
  line: text.detail,
});
