import { onToday } from "@foyer/shared";
import { use, useCallback } from "react";
import { View } from "react-native";
import { onlySpoken } from "../design/views";
import { Words } from "../design/words";
import { EmptyPlace } from "../frame/empty-place";
import { PagePartsContext } from "../frame/parts";
import { useSaidAsItChanges } from "../frame/said-as-it-changes";
import { CaretInSight } from "../writing/caret-in-sight";
import { DatedRows, useDatedRows } from "../writing/dated-rows";
import { useEditor } from "../writing/editor-context";
import type { Paper } from "../writing/paper";
import { useRead } from "./household-context";
import type { Clock, HouseholdView } from "./view";

/** The list of Today: what there is to do and where to be, the late tasks first. */
export function TodayList({ paper }: { paper: Paper }) {
  const parts = use(PagePartsContext);
  const editor = useEditor();
  const named = useRead(editor.on, (on) => (on && editor.isAtHour(on.id) ? on.id : null));
  const read = useCallback(
    (view: HouseholdView, clock: Clock) =>
      onToday(view, clock).filter(({ item }) => item.id !== named),
    [named],
  );
  const rows = useDatedRows(paper, read);
  const tasks = rows.filter(({ task }) => task);
  const allDone = tasks.length > 0 && tasks.every(({ tickedBy }) => tickedBy !== null);
  const done = allDone ? "Everything for today is done" : null;
  const said = useSaidAsItChanges(done);
  return (
    <>
      <DatedRows paper={paper} rows={rows} />
      {rows.length === 0 ? <EmptyPlace place="today" /> : null}
      <View {...said} style={onlySpoken}>
        {done ? <Words kind="detail">{done}</Words> : null}
      </View>
      <CaretInSight paper={paper} parts={parts} />
    </>
  );
}
