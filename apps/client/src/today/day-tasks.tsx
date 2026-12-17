import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { useLayout } from "../design/styles";
import { sizes, spacing } from "../design/tokens";
import { memberColour } from "../people/members";
import { useHousehold } from "../shell/household";
import { useInFront } from "../shell/in-front";
import { clearOfPile } from "../shell/pile-places";
import { currentOccurrence } from "../tasks/repeats";
import { TaskList } from "../tasks/task-list";
import { dayList, daySpaces, listedItems, tickedSinceShown, whoTicked } from "../tasks/task-lists";
import { useTick } from "../tasks/ticking";
import { tickedTheLast } from "./all-done";
import { AllDoneNote, useAllDone } from "./all-done-note";
import { todayTitle } from "./today-title";

/** The open tasks of `day`, from every space that isn't archived, and the bills paid by hand due
 *  then, as Today lists them, under `before`, clear of the pile of papers at its foot on a phone. A
 *  task ticked while its view is in front stays, crossed out, until another view or day is shown. A
 *  task held can be carried to another space's card. */
export function DayTasks({
  day,
  today,
  before,
  onOpenItem,
}: {
  day: string;
  today: string;
  before?: ReactNode;
  onOpenItem: (itemId: string) => void;
}) {
  const { member, state } = useHousehold();
  const tick = useTick();
  const allDone = useAllDone();
  const inFront = useInFront();
  const { wide, margin } = useLayout();
  const [holding, setHolding] = useState(false);
  const shown = useRef({ day, tasks: new Map<string, Item>(), open: new Set<string>() });
  const items = listedItems(state);
  const spaces = daySpaces(state);
  const ticked = whoTicked(state.items, state.completions.values());
  const kept =
    inFront && shown.current.day === day
      ? tickedSinceShown(
          shown.current.tasks,
          new Map(items.map((item) => [item.id, item])),
          state.completions.values(),
        )
      : new Map<string, { item: Item; doneBy: string }>();
  const tasks = dayList(
    day,
    today,
    spaces,
    items.map((item) => kept.get(item.id)?.item ?? item),
    new Set([...ticked.keys()].filter((id) => !kept.has(id))),
  );
  const crossedOut = new Map([
    ...ticked,
    ...[...kept].map(([id, { doneBy }]) => [id, doneBy] as const),
  ]);
  const open = new Set(tasks.flatMap(({ id }) => (crossedOut.has(id) ? [] : [id])));
  const onTick = (itemId: string, ticking: boolean) => {
    const was = kept.get(itemId)?.item;
    tick(itemId, ticking, was ? currentOccurrence(was) : undefined);
  };
  useEffect(() => {
    const before = shown.current;
    if (inFront && day === today && before.day === day) {
      if (tickedTheLast(member.id, before.open, open, crossedOut)) allDone.write();
    }
    shown.current = {
      day,
      tasks: new Map(inFront ? tasks.map((task) => [task.id, task]) : []),
      open: inFront ? open : new Set(),
    };
  });
  const named = todayTitle(day, today);

  return (
    <ScrollView
      style={styles.fill}
      scrollEnabled={!holding}
      contentContainerStyle={[
        styles.list,
        {
          paddingHorizontal: margin,
          paddingBottom: wide ? margin * 2 + sizes.capture.wide : clearOfPile,
        },
      ]}
    >
      {before}
      <TaskList
        heading={`Tasks for ${named.name}`}
        headingShown={false}
        tasks={tasks.map((item) => ({ item, depth: 0 }))}
        empty={`No tasks ${named.when}.`}
        spaces={spaces}
        day={day}
        ticked={crossedOut}
        members={state.members}
        onOpenTask={onOpenItem}
        onTick={onTick}
        carries
        onHolding={setHolding}
      />
      {day === today ? (
        <AllDoneNote written={allDone.written} colour={memberColour(member.id, state.members)} />
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  list: { paddingTop: spacing.medium, gap: spacing.medium },
});
