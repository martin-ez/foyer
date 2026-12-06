import { calendarLayout, dayAt, dropOnDayPage, keepInDay } from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Button } from "../design/buttons";
import { sheet, text, useLayout } from "../design/styles";
import { colours, sizes, spacing } from "../design/tokens";
import { openNote } from "../notebook/open-note";
import { describeDay, localToday } from "../page/calendar-date";
import { pageIdOf, sizeOf } from "../page/open-page";
import { BringListBack } from "../page/page-bar";
import { PageBesideList } from "../page/page-beside-list";
import { PageView } from "../page/page-view";
import type { Point } from "../page/sheet-camera";
import { useHousehold } from "../shell/household";
import { Arrows, TitleRow } from "../shell/title-row";
import type { SpotOnDay } from "../sync/household-sync";
import { TaskEditor } from "../tasks/task-editor";
import { doneTasks } from "../tasks/task-lists";
import { AddToDay } from "./add-to-day";
import { CalendarLabels } from "./calendar-labels";
import { calendarTitle, showsToday } from "./calendar-title";
import { type CalendarView, calendarPage, stepCalendar } from "./calendar-view";
import { EventsPanel } from "./events-panel";
import { ConnectGooglePrompt } from "./google-calendar-views";
import { SpanSwitch } from "./span-switch";

type Moving = { stickerId: string; at: Point; date: string };

/** The household's calendar, open on today's day page, with dated tasks and events as stickers on
 *  their days, at their times on a day page. Tapping an empty day adds something there, dropping a
 *  sticker on another day asks first, and the upcoming events or a tapped sticker's item show above,
 *  or on a wide screen beside a day's page, which can take the whole width. */
export function CalendarScreen() {
  const { state, sync } = useHousehold();
  const [view, setView] = useState<CalendarView>(() => ({ span: "day", date: localToday() }));
  const [opened, setOpened] = useState<string | "new" | null>(null);
  const [adding, setAdding] = useState<{ date: string; spot: SpotOnDay } | null>(null);
  const [moving, setMoving] = useState<Moving | null>(null);
  const [spread, setSpread] = useState(false);
  const page = calendarPage(view);
  const pageId = pageIdOf(page);
  const size = sizeOf(page, state.pages);
  const layout = calendarLayout(pageId, size);
  const { wide } = useLayout();
  const today = localToday();
  const named = calendarTitle(view, today, wide);
  const openedItem = opened === null || opened === "new" ? undefined : state.items.get(opened);
  const open = (itemId: string | "new" | null) => {
    setAdding(null);
    const item = itemId === null ? undefined : state.items.get(itemId);
    if (item?.kind === ItemKind.NOTE) openNote(item, state.spaces);
    else setOpened(itemId);
  };
  const tapDay = (at: Point) => {
    const date = dayAt(pageId, size, at);
    if (date === null) return;
    const inDay = keepInDay(pageId, size, date, at);
    const onDayPage = dropOnDayPage(pageId, size, inDay);
    setOpened(null);
    setAdding({ date, spot: { pageId, ...(onDayPage ?? { at: inDay }) } });
  };

  return (
    <PageBesideList
      kind="day"
      beside={view.span === "day"}
      title={
        <TitleRow
          title={named.title}
          subtitle={named.subtitle}
          before={
            wide && spread && view.span === "day" ? (
              <BringListBack kind="day" onPress={() => setSpread(false)} />
            ) : undefined
          }
        >
          {showsToday(view, today) ? null : (
            <Button title="Today" small onPress={() => setView({ ...view, date: today })} />
          )}
          <Arrows
            unit={view.span}
            tight={!wide}
            onStep={(steps) => setView(stepCalendar(view, steps))}
          />
          <SpanSwitch span={view.span} onPick={(span) => setView({ ...view, span })} />
        </TitleRow>
      }
      list={
        <>
          <ConnectGooglePrompt />
          {openedItem?.kind === ItemKind.TASK ? (
            <TaskEditor
              key={openedItem.id}
              task={openedItem}
              done={doneTasks(state.items, state.completions.values()).has(openedItem.id)}
              state={state}
              sync={sync}
              onShowOnPage={() => open(null)}
              onOpenTask={open}
              onClose={() => open(null)}
            />
          ) : adding ? (
            <AddToDay
              key={`${adding.date} ${adding.spot.at.x} ${adding.spot.at.y}`}
              date={adding.date}
              spot={adding.spot}
              state={state}
              sync={sync}
              onClose={() => setAdding(null)}
            />
          ) : (
            <EventsPanel open={openedItem || opened === "new" ? opened : null} onOpen={open} />
          )}
        </>
      }
      page={size}
      spread={spread}
      onSpread={setSpread}
      onTurn={() => setView(stepCalendar(view, 1))}
    >
      <PageView
        page={page}
        ruling={layout?.ruling}
        onOpenItem={open}
        onTapPage={tapDay}
        onDropOnDay={(sticker, at, date) => setMoving({ stickerId: sticker.id, at, date })}
      >
        {layout ? (
          <CalendarLabels
            layout={layout}
            today={localToday()}
            onOpenDay={(date) => setView({ span: "day", date })}
          />
        ) : null}
      </PageView>
      {moving ? (
        <AskToChangeDate
          date={moving.date}
          onAnswer={(yes) => {
            if (yes) sync.moveToDay(moving.stickerId, moving.at, moving.date);
            setMoving(null);
          }}
        />
      ) : null}
    </PageBesideList>
  );
}

function AskToChangeDate({ date, onAnswer }: { date: string; onAnswer: (yes: boolean) => void }) {
  return (
    <View style={styles.cover}>
      <View style={styles.dialog} role="dialog" aria-label="Change the date?">
        <Text style={styles.question}>Did you mean to change the date to {describeDay(date)}?</Text>
        <View style={styles.row}>
          <Button title="Change the date" look="ink" onPress={() => onAnswer(true)} />
          <Button title="Put it back" onPress={() => onAnswer(false)} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colours.dimmed,
  },
  dialog: {
    ...sheet,
    maxWidth: sizes.panel,
    margin: spacing.large,
    padding: spacing.large,
    gap: spacing.medium,
  },
  question: text.message,
  row: { flexDirection: "row", flexWrap: "wrap", gap: spacing.small },
});
