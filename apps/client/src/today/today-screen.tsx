import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { EventEditor, spacesWithCalendar } from "../calendar/events-panel";
import { sizes, spacing } from "../design/tokens";
import { openNote } from "../notebook/open-note";
import { describeDay, localToday } from "../page/calendar-date";
import { useHousehold } from "../shell/household";
import { TitleRow } from "../shell/title-row";
import { TaskEditor } from "../tasks/task-editor";
import { todayList, whoTicked } from "../tasks/task-lists";
import { TaskList } from "../tasks/tasks-panel";
import { useTick } from "../tasks/ticking";
import { eventTodayShows } from "./today-event";
import { TodayEventTicket } from "./today-event-ticket";

/** Today: the one event it shows, on now or next, and the tasks for it, in spaces that aren't
 *  archived. Tasks can be ticked, and tapping a task or the event opens it above the list. */
export function TodayScreen() {
  const { state, sync } = useHousehold();
  const tick = useTick();
  const [openId, setOpenId] = useState<string | null>(null);
  const today = localToday();
  const listed = new Set(state.spaces.map(({ id }) => id));
  const items = [...state.items.values()].filter(({ spaceId }) => listed.has(spaceId));
  const ticked = whoTicked(state.items, state.completions.values());
  const done = new Set(ticked.keys());
  const event = eventTodayShows(items);
  const tasks = todayList(today, state.spaces, items, state.stickers.values(), done);
  const open = openId === null ? undefined : state.items.get(openId);
  const openItem = (itemId: string) => {
    const item = state.items.get(itemId);
    if (item?.kind === ItemKind.NOTE) openNote(item, state.spaces);
    else setOpenId(itemId);
  };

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
        {event ? (
          <TodayEventTicket
            shown={event}
            space={state.spaces.find(({ id }) => id === event.event.spaceId)}
            onOpen={() => openItem(event.event.id)}
          />
        ) : null}
        <TaskList
          heading="Tasks"
          tasks={tasks.map((item) => ({ item, depth: 0 }))}
          empty="Nothing to do today"
          spaces={state.spaces}
          inToday
          ticked={ticked}
          members={state.members}
          onOpenTask={openItem}
          onTick={tick}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  lists: { padding: spacing.medium, gap: spacing.large, maxWidth: sizes.column },
});
