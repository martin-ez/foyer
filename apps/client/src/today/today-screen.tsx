import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { EventEditor, spacesWithCalendar } from "../calendar/events-panel";
import { sizes, spacing } from "../design/tokens";
import { openNote } from "../notebook/open-note";
import { describeDay, localToday } from "../page/calendar-date";
import { useHousehold } from "../shell/household";
import { useInFront } from "../shell/in-front";
import { TitleRow } from "../shell/title-row";
import { currentOccurrence } from "../tasks/repeats";
import { TaskEditor } from "../tasks/task-editor";
import { tickedSinceShown, todayList, whoTicked } from "../tasks/task-lists";
import { TaskList } from "../tasks/tasks-panel";
import { useTick } from "../tasks/ticking";
import { eventTodayShows } from "./today-event";
import { TodayEventTicket } from "./today-event-ticket";

/** Today: the event on now or next, and the open tasks for it, in spaces that aren't archived. A
 *  task ticked while Today is in front, here or elsewhere, stays where it was, crossed out, until
 *  another view is opened. Tapping a task or the event opens it above the list. */
export function TodayScreen() {
  const { state, sync } = useHousehold();
  const tick = useTick();
  const inFront = useInFront();
  const shown = useRef(new Map<string, Item>());
  const [openId, setOpenId] = useState<string | null>(null);
  const today = localToday();
  const listed = new Set(state.spaces.map(({ id }) => id));
  const items = [...state.items.values()].filter(({ spaceId }) => listed.has(spaceId));
  const ticked = whoTicked(state.items, state.completions.values());
  const done = new Set(ticked.keys());
  const kept = inFront
    ? tickedSinceShown(
        shown.current,
        new Map(items.map((item) => [item.id, item])),
        state.completions.values(),
      )
    : new Map<string, { item: Item; doneBy: string }>();
  const event = eventTodayShows(items);
  const tasks = todayList(
    today,
    state.spaces,
    items.map((item) => kept.get(item.id)?.item ?? item),
    new Set([...done].filter((id) => !kept.has(id))),
  );
  const crossedOut = new Map([
    ...ticked,
    ...[...kept].map(([id, { doneBy }]) => [id, doneBy] as const),
  ]);
  const onTick = (itemId: string, ticking: boolean) => {
    const was = kept.get(itemId)?.item;
    tick(itemId, ticking, was ? currentOccurrence(was) : undefined);
  };
  useEffect(() => {
    shown.current = new Map(inFront ? tasks.map((task) => [task.id, task]) : []);
  });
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
          ticked={crossedOut}
          members={state.members}
          onOpenTask={openItem}
          onTick={onTick}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  lists: { padding: spacing.medium, gap: spacing.large, maxWidth: sizes.column },
});
