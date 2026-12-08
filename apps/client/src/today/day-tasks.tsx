import type { Item } from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { useLayout } from "../design/styles";
import { pile, sizes, spacing } from "../design/tokens";
import { useHousehold } from "../shell/household";
import { useInFront } from "../shell/in-front";
import { currentOccurrence } from "../tasks/repeats";
import { dayList, tickedSinceShown, whoTicked } from "../tasks/task-lists";
import { TaskList } from "../tasks/tasks-panel";
import { useTick } from "../tasks/ticking";
import { todayTitle } from "./today-title";

/** The open tasks of `day`, from every space that isn't archived, as Today lists them, under
 *  `before`, clear of the pile of papers at its foot on a phone. A task ticked while its view is in
 *  front stays, crossed out, until another view or day is shown. A task held can be carried to
 *  another space's card. */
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
  const { state } = useHousehold();
  const tick = useTick();
  const inFront = useInFront();
  const { wide, margin } = useLayout();
  const [holding, setHolding] = useState(false);
  const shown = useRef({ day, tasks: new Map<string, Item>() });
  const items = listedItems(state);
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
    state.spaces,
    items.map((item) => kept.get(item.id)?.item ?? item),
    new Set([...ticked.keys()].filter((id) => !kept.has(id))),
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
        spaces={state.spaces}
        day={day}
        ticked={crossedOut}
        members={state.members}
        onOpenTask={onOpenItem}
        onTick={onTick}
        carries
        onHolding={setHolding}
      />
    </ScrollView>
  );
}

/** The items of every space that isn't archived, which a day's list and Today's event come from. */
export function listedItems(state: {
  items: ReadonlyMap<string, Item>;
  spaces: readonly { id: string }[];
}): Item[] {
  const listed = new Set(state.spaces.map(({ id }) => id));
  return [...state.items.values()].filter(({ spaceId }) => listed.has(spaceId));
}

const clearOfPile =
  Math.max(
    sizes.captureCorner.phone.bottom + sizes.capture.phone,
    ...pile.slots.map(({ shows }) => shows),
  ) + spacing.medium;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  list: { paddingTop: spacing.medium, gap: spacing.medium },
});
