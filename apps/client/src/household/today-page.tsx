import { onToday } from "@foyer/shared";
import { use, useCallback, useLayoutEffect, useMemo } from "react";
import { View } from "react-native";
import { addGround } from "../calendar/day-grounds";
import { onlySpoken } from "../design/views";
import { Words } from "../design/words";
import { useColumn } from "../frame/column";
import { EmptyPlace } from "../frame/empty-place";
import { PlacePage } from "../frame/paper-page";
import { PagePartsContext } from "../frame/parts";
import { useSaidAsItChanges } from "../frame/said-as-it-changes";
import { useHolds } from "../moving/use-holds";
import { CaretInSight } from "../writing/caret-in-sight";
import { DatedRows, useAddsHere, useDatedRows } from "../writing/dated-rows";
import { useEditor } from "../writing/editor-context";
import { Paper } from "../writing/paper";
import { useClock } from "./clock";
import { longDayWords } from "./date-words";
import { useRead } from "./household-context";
import type { Clock, HouseholdView } from "./view";

/** What the household has to do and where it has to be today, from wherever it lives. */
export function TodayPage() {
  const { today } = useClock();
  const parts = use(PagePartsContext);
  const paper = useMemo(() => new Paper("today", "today", { day: today }), [today]);
  useAddsHere(paper);
  const isBeside = useColumn() !== null;
  useHolds(paper, parts, isBeside);
  const editor = useEditor();
  const named = useRead(editor.on, (on) => (on && editor.isAtHour(on.id) ? on.id : null));
  const read = useCallback(
    (view: HouseholdView, clock: Clock) =>
      onToday(view, clock).filter(({ item }) => item.id !== named),
    [named],
  );
  const rows = useDatedRows(paper, read);
  useLayoutEffect(() => {
    if (!isBeside || !parts.scroll) return;
    return addGround({ over: "list", day: today, element: parts.scroll });
  }, [isBeside, parts, today]);
  const tasks = rows.filter(({ task }) => task);
  const allDone = tasks.length > 0 && tasks.every(({ tickedBy }) => tickedBy !== null);
  const done = allDone ? "Everything for today is done" : null;
  const said = useSaidAsItChanges(done);
  return (
    <PlacePage seed="today" name="Today" hue="today" beside={longDayWords(today)}>
      <DatedRows paper={paper} rows={rows} />
      {rows.length === 0 ? <EmptyPlace place="today" /> : null}
      <View {...said} style={onlySpoken}>
        {done ? <Words kind="detail">{done}</Words> : null}
      </View>
      <CaretInSight paper={paper} parts={parts} />
    </PlacePage>
  );
}
