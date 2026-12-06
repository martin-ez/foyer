import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { todayEvents } from "../calendar/events";
import { EventEditor, spacesWithCalendar } from "../calendar/events-panel";
import { sizes, spacing } from "../design/tokens";
import { openNote } from "../notebook/open-note";
import { describeDay, localToday } from "../page/calendar-date";
import { useHousehold } from "../shell/household";
import { TitleRow } from "../shell/title-row";
import { TaskEditor } from "../tasks/task-editor";
import { doneTasks, todayList } from "../tasks/task-lists";
import { TaskList } from "../tasks/tasks-panel";
import { useTick } from "../tasks/ticking";

/** Today: its events and the tasks for it, in spaces that aren't archived. Tasks can be ticked, and
 *  tapping a task or an event opens it above the lists. */
export function TodayScreen() {
  const { state, sync } = useHousehold();
  const tick = useTick();
  const [openId, setOpenId] = useState<string | null>(null);
  const today = localToday();
  const listed = new Set(state.spaces.map(({ id }) => id));
  const items = [...state.items.values()].filter(({ spaceId }) => listed.has(spaceId));
  const done = doneTasks(state.items, state.completions.values());
  const events = todayEvents(items);
  const tasks = todayList(today, state.spaces, items, state.stickers.values(), done);
  const open = openId === null ? undefined : state.items.get(openId);
  const asList = (shown: Item[]) => shown.map((item) => ({ item, depth: 0 }));
  const openItem = (itemId: string) => {
    const item = state.items.get(itemId);
    if (item?.kind === ItemKind.NOTE) openNote(item, state.spaces);
    else setOpenId(itemId);
  };
  const lists = { done, spaces: state.spaces, onOpenTask: openItem, onTick: tick };

  return (
    <View style={styles.fill}>
      <TitleRow title="Today" subtitle={describeDay(today)} />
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
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  lists: { padding: spacing.medium, maxWidth: sizes.column },
});
