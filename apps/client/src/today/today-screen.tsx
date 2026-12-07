import { calendarLayout, tapOnCalendar } from "@foyer/shared";
import { type Item, ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { AddToDay } from "../calendar/add-to-day";
import { AroundCalendarPage } from "../calendar/around-page";
import { CalendarLabels } from "../calendar/calendar-labels";
import { allDayOn, countOnDay, moreInHead } from "../calendar/day-stickers";
import { EventEditor, spacesWithCalendar } from "../calendar/events-panel";
import { useMinute } from "../calendar/use-minute";
import { Button } from "../design/buttons";
import { useLayout } from "../design/styles";
import { sizes, spacing } from "../design/tokens";
import { openNote } from "../notebook/open-note";
import { addDays, localToday } from "../page/calendar-date";
import { type OpenPage, pageIdOf, sizeOf } from "../page/open-page";
import { BringListBack } from "../page/page-bar";
import { PageBesideList } from "../page/page-beside-list";
import { PageView } from "../page/page-view";
import type { Point } from "../page/sheet-camera";
import { CaptureAtFoot } from "../shell/capture-place";
import { useHousehold } from "../shell/household";
import { useInFront } from "../shell/in-front";
import { Arrows, TitleRow } from "../shell/title-row";
import { currentOccurrence } from "../tasks/repeats";
import { TaskEditor } from "../tasks/task-editor";
import { dayList, tickedSinceShown, whoTicked } from "../tasks/task-lists";
import { TaskList } from "../tasks/tasks-panel";
import { useTick } from "../tasks/ticking";
import { eventTodayShows } from "./today-event";
import { TodayEventTicket } from "./today-event-ticket";
import { todayTitle } from "./today-title";

/** Today: the open tasks of the day it shows, from every space that isn't archived, and on a wide
 *  screen the day's page beside them. A task ticked while it's in front stays, crossed out, until
 *  another view or day is shown. */
export function TodayScreen() {
  const { state, sync } = useHousehold();
  const tick = useTick();
  const inFront = useInFront();
  const { wide, margin } = useLayout();
  const now = useMinute();
  const today = localToday(new Date(now));
  const [picked, setPicked] = useState<string | null>(null);
  const day = picked ?? today;
  const [spread, setSpread] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState<{ date: string; time: number | null } | null>(null);
  const shown = useRef({ day, tasks: new Map<string, Item>() });
  const listed = new Set(state.spaces.map(({ id }) => id));
  const items = [...state.items.values()].filter(({ spaceId }) => listed.has(spaceId));
  const ticked = whoTicked(state.items, state.completions.values());
  const done = new Set(ticked.keys());
  const kept =
    inFront && shown.current.day === day
      ? tickedSinceShown(
          shown.current.tasks,
          new Map(items.map((item) => [item.id, item])),
          state.completions.values(),
        )
      : new Map<string, { item: Item; doneBy: string }>();
  const event = day === today && !wide ? eventTodayShows(items, new Date(now)) : null;
  const tasks = dayList(
    day,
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
    shown.current = { day, tasks: new Map(inFront ? tasks.map((task) => [task.id, task]) : []) };
  });
  const show = (date: string) => {
    setAdding(null);
    setPicked(date === today ? null : date);
  };
  const open = openId === null ? undefined : state.items.get(openId);
  const openItem = (itemId: string) => {
    setAdding(null);
    const item = state.items.get(itemId);
    if (item?.kind === ItemKind.NOTE) openNote(item, state.spaces);
    else setOpenId(itemId);
  };
  const named = todayTitle(day, today);

  const title = (
    <TitleRow
      title={named.title}
      subtitle={named.subtitle}
      before={
        wide && spread ? <BringListBack kind="day" onPress={() => setSpread(false)} /> : undefined
      }
    >
      {day === today ? null : <Button title="Today" small onPress={() => show(today)} />}
      <Arrows unit="day" onStep={(steps) => show(addDays(day, steps))} />
    </TitleRow>
  );
  const above =
    open?.kind === ItemKind.TASK ? (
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
    ) : adding ? (
      <AddToDay
        key={`${adding.date} ${adding.time}`}
        date={adding.date}
        time={adding.time}
        state={state}
        sync={sync}
        onClose={() => setAdding(null)}
      />
    ) : null;
  const list = (
    <ScrollView
      style={styles.fill}
      contentContainerStyle={[
        styles.list,
        {
          paddingHorizontal: margin,
          paddingBottom: wide ? margin * 2 + sizes.capture.wide : clearOfCapture,
        },
      ]}
    >
      {event ? (
        <TodayEventTicket
          shown={event}
          space={state.spaces.find(({ id }) => id === event.event.spaceId)}
          onOpen={() => openItem(event.event.id)}
        />
      ) : null}
      <TaskList
        heading={`Tasks for ${named.name}`}
        headingShown={false}
        tasks={tasks.map((item) => ({ item, depth: 0 }))}
        empty={`Nothing to do ${named.when}`}
        spaces={state.spaces}
        day={day}
        ticked={crossedOut}
        members={state.members}
        onOpenTask={openItem}
        onTick={onTick}
      />
    </ScrollView>
  );

  if (!wide) {
    return (
      <View style={styles.fill}>
        {title}
        {above}
        {list}
      </View>
    );
  }
  return (
    <TodayBesideItsPage
      day={day}
      today={today}
      title={title}
      list={
        <>
          {above}
          {list}
          {spread ? null : <CaptureAtFoot inset={margin} />}
        </>
      }
      spread={spread}
      onSpread={setSpread}
      onShow={show}
      onOpenItem={openItem}
      onTapPage={(tapped) => {
        setOpenId(null);
        setAdding(tapped);
      }}
    />
  );
}

function TodayBesideItsPage({
  day,
  today,
  title,
  list,
  spread,
  onSpread,
  onShow,
  onOpenItem,
  onTapPage,
}: {
  day: string;
  today: string;
  title: ReactNode;
  list: ReactNode;
  spread: boolean;
  onSpread: (spread: boolean) => void;
  onShow: (date: string) => void;
  onOpenItem: (itemId: string) => void;
  onTapPage: (tapped: { date: string; time: number | null }) => void;
}) {
  const { state } = useHousehold();
  const page: OpenPage = { kind: "day", date: day };
  const pageId = pageIdOf(page);
  const size = sizeOf(page, state.pages);
  const layout = calendarLayout(pageId, size);
  const tap = (at: Point) => {
    const tapped = tapOnCalendar(pageId, size, at);
    if (tapped !== null) onTapPage(tapped);
  };
  return (
    <PageBesideList
      kind="day"
      title={title}
      list={list}
      page={size}
      spread={spread}
      onSpread={onSpread}
      onTurn={() => onShow(addDays(day, 1))}
    >
      <PageView
        page={page}
        ruling={layout?.ruling}
        onOpenItem={onOpenItem}
        onTapPage={tap}
        around={layout ? <AroundCalendarPage layout={layout} /> : null}
      >
        {layout ? (
          <CalendarLabels
            layout={layout}
            today={today}
            countOn={(date) => countOnDay(date, state.items.values(), state.stickers.values())}
            allDayOn={(date) => allDayOn(date, state.stickers.values())}
            moreOn={(date) => moreInHead(date, state.stickers.values())}
            onOpenDay={onShow}
          />
        ) : null}
      </PageView>
    </PageBesideList>
  );
}

const clearOfCapture = sizes.captureCorner.phone.bottom + sizes.capture.phone + spacing.medium;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  list: { paddingTop: spacing.medium, gap: spacing.medium },
});
