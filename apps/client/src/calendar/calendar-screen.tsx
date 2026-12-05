import { calendarLayout, dayAt, dropOnDayPage, keepInDay } from "@foyer/shared";
import { ItemKind } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { useState } from "react";
import { Button, Pressable, StyleSheet, Text, View } from "react-native";
import { printed, stuck } from "../design/styles";
import { colours, sizes } from "../design/tokens";
import { openNote } from "../notebook/open-note";
import { describeDay, localToday } from "../page/calendar-date";
import { describePage, pageIdOf, sizeOf } from "../page/open-page";
import { PageView } from "../page/page-view";
import type { Point } from "../page/sheet-camera";
import { TitleBar } from "../shell/bars";
import { useHousehold } from "../shell/household";
import type { SpotOnDay } from "../sync/household-sync";
import { TaskEditor } from "../tasks/task-editor";
import { doneTasks } from "../tasks/task-lists";
import { AddToDay } from "./add-to-day";
import { CalendarLabels } from "./calendar-labels";
import { type CalendarSpan, type CalendarView, calendarPage, stepCalendar } from "./calendar-view";
import { EventsPanel } from "./events-panel";
import { ConnectGooglePrompt } from "./google-calendar-views";

const spans: { span: CalendarSpan; name: string }[] = [
  { span: "day", name: "Day" },
  { span: "week", name: "Week" },
  { span: "month", name: "Month" },
];

type Moving = { stickerId: string; at: Point; date: string };

/** The household's calendar, open on today's day page, with dated tasks and events as stickers on
 *  their days, at their times on a day page. Tapping an empty day adds something there, dropping a
 *  sticker on another day asks first, and the upcoming events or a tapped sticker's item show above. */
export function CalendarScreen() {
  const { state, sync } = useHousehold();
  const [view, setView] = useState<CalendarView>(() => ({ span: "day", date: localToday() }));
  const [opened, setOpened] = useState<string | "new" | null>(null);
  const [adding, setAdding] = useState<{ date: string; spot: SpotOnDay } | null>(null);
  const [moving, setMoving] = useState<Moving | null>(null);
  const page = calendarPage(view);
  const pageId = pageIdOf(page);
  const size = sizeOf(page, state.pages);
  const layout = calendarLayout(pageId, size);
  const openedItem = opened === null || opened === "new" ? undefined : state.items.get(opened);
  const open = (itemId: string | "new" | null) => {
    setAdding(null);
    if (itemId !== null && state.items.get(itemId)?.kind === ItemKind.NOTE) openNote(itemId);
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
    <View style={styles.fill}>
      <TitleBar
        title={describePage(page, state)}
        after={<SpanPicker span={view.span} onPick={(span) => setView({ ...view, span })} />}
      >
        <Button title="Today" onPress={() => setView({ ...view, date: localToday() })} />
        <Button title={`Previous ${view.span}`} onPress={() => setView(stepCalendar(view, -1))} />
        <Button title={`Next ${view.span}`} onPress={() => setView(stepCalendar(view, 1))} />
      </TitleBar>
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
      <View style={styles.fill}>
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
      </View>
    </View>
  );
}

function AskToChangeDate({ date, onAnswer }: { date: string; onAnswer: (yes: boolean) => void }) {
  return (
    <View style={styles.cover}>
      <View style={styles.dialog} role="dialog" aria-label="Change the date?">
        <Text style={styles.question}>Did you mean to change the date to {describeDay(date)}?</Text>
        <View style={styles.row}>
          <Button title="Change the date" onPress={() => onAnswer(true)} />
          <Button title="Put it back" onPress={() => onAnswer(false)} />
        </View>
      </View>
    </View>
  );
}

function SpanPicker({
  span,
  onPick,
}: {
  span: CalendarSpan;
  onPick: (span: CalendarSpan) => void;
}) {
  return (
    <View style={styles.picker} accessibilityRole="radiogroup" accessibilityLabel="Calendar view">
      {spans.map((choice) => {
        const picked = choice.span === span;
        return (
          <Pressable
            key={choice.span}
            accessibilityRole="radio"
            aria-checked={picked}
            onPress={() => onPick(choice.span)}
            style={[styles.choice, picked ? styles.picked : null]}
          >
            <Text style={[styles.choiceName, picked ? styles.pickedName : null]}>
              {choice.name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  picker: {
    flexDirection: "row",
    borderColor: colours.rule,
    borderWidth: 1,
    borderRadius: 3,
    overflow: "hidden",
  },
  choice: { minHeight: sizes.touchTarget, justifyContent: "center", paddingHorizontal: 14 },
  picked: { backgroundColor: colours.rule },
  choiceName: { ...printed.regular, fontSize: 16, color: colours.strong },
  pickedName: printed.semiBold,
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
    maxWidth: 420,
    margin: 16,
    padding: 16,
    gap: 12,
    borderRadius: 3,
    backgroundColor: colours.sticker,
    ...stuck,
  },
  question: { ...printed.regular, fontSize: 15, color: colours.strong },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
