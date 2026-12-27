import { isGoingOn } from "@foyer/shared";
import { use, useLayoutEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { stylesFrom } from "../design/design";
import { HabitMark } from "../design/habit-mark";
import { keepsCaret } from "../design/views";
import { Words } from "../design/words";
import { EmptyPlace } from "../frame/empty-place";
import { PlacePage } from "../frame/paper-page";
import { PagePartsContext } from "../frame/parts";
import { useStore } from "../frame/store";
import { useClock } from "../household/clock";
import { useRead, useView } from "../household/household-context";
import { CaretInSight } from "../writing/caret-in-sight";
import { useEditor } from "../writing/editor-context";
import { RowList } from "../writing/row-list";
import { DayOfQuilt } from "./day-of-quilt";
import { habitFacts } from "./habit-facts";
import { DoneRow, HabitRow, PuzzleRow } from "./habit-row";
import { HabitsPaper, habitsPageId } from "./habits-paper";
import { doneOn, quiltOf } from "./quilt";
import { quiltDay, showQuiltDay } from "./quilt-at";
import { Quilt } from "./quilt-view";

/** The page of someone's Habits: the quilt of every day they did them, and under it, the habits to
 *  tick for today, or what was done on the day of the quilt they tapped. */
export function HabitsPage({ habitsId }: { habitsId: string }) {
  const [paper] = useState(() => new HabitsPaper(habitsId));
  const editor = useEditor();
  const { today } = useClock();
  const isTyping = useRead(editor.on, (on) => on?.paper === paper);
  const outlined = useStore(quiltDay) ?? today;
  const day = isTyping ? today : outlined;
  useLayoutEffect(() => {
    showQuiltDay();
    editor.shown(paper);
    return () => editor.left(paper);
  }, [editor, paper]);
  useLayoutEffect(() => {
    if (isTyping) showQuiltDay();
  }, [isTyping]);
  return (
    <PlacePage seed={habitsPageId} name="Habits" hue="habits" beside="Only you see them">
      <Quilt label="Every habit, by day" />
      <DayOfQuilt day={day} />
      {day === today ? <ToTick paper={paper} /> : <DoneThen paper={paper} day={day} />}
    </PlacePage>
  );
}

function ToTick({ paper }: { paper: HabitsPaper }) {
  const editor = useEditor();
  const parts = use(PagePartsContext);
  const { today } = useClock();
  const styles = useStyles();
  const rowIds = useView((view) => paper.rowsIn(view).map(({ id }) => id));
  return (
    <>
      <PuzzleRow day={today} />
      <RowList paper={paper} parts={parts} rowIds={rowIds}>
        {rowIds.map((id) => (
          <HabitRow key={id} paper={paper} id={id} />
        ))}
      </RowList>
      {rowIds.length === 0 ? <EmptyPlace place="habits" /> : null}
      <Pressable
        role="button"
        aria-label="Add at the end"
        {...keepsCaret}
        onPress={() => editor.add(paper)}
        style={styles.blank}
      />
      <CaretInSight paper={paper} parts={parts} />
    </>
  );
}

function DoneThen({ paper, day }: { paper: HabitsPaper; day: string }) {
  const editor = useEditor();
  const { today } = useClock();
  const styles = useStyles();
  const done = useView((view) => doneOn(quiltOf(view, today), day).map(({ id }) => id));
  const puzzleId = useView((view) => view.puzzle?.id ?? null);
  const forgotten = useView((view) =>
    paper.rowsIn(view).flatMap(({ id }) => {
      const item = view.item(id);
      const facts = habitFacts(view, id, { day, today });
      return item && isGoingOn(item) && facts && !done.includes(id) ? [facts] : [];
    }),
  );
  return (
    <>
      {done.map((id) =>
        id === puzzleId ? <PuzzleRow key={id} day={day} /> : <DoneRow key={id} id={id} day={day} />,
      )}
      {done.length === 0 ? (
        <Words kind="text" tone="label" style={styles.nothing}>
          Nothing ticked this day.
        </Words>
      ) : null}
      {forgotten.length > 0 ? (
        <>
          <Words kind="part" style={styles.forgot}>
            Forgot to tick one?
          </Words>
          <View style={styles.forgotten}>
            {forgotten.map(({ id, name, icon, hue }) => (
              <Pressable
                key={id}
                role="button"
                aria-label={`Tick ${name || "No name"}`}
                onPress={() => editor.tick(id, day, true)}
                style={styles.one}
              >
                <HabitMark id={id} icon={icon} hue={hue} tickedBy={null} />
                <Words kind="smallChoice" style={styles.name}>
                  {name || "No name"}
                </Words>
              </Pressable>
            ))}
          </View>
        </>
      ) : null}
    </>
  );
}

const useStyles = stylesFrom(({ grow, sizes, spacing }) => ({
  blank: { flexGrow: 1, minHeight: sizes.touch, outlineWidth: 0 },
  nothing: { paddingVertical: spacing.close, paddingHorizontal: spacing.page },
  forgot: {
    paddingTop: spacing.mark,
    paddingBottom: grow(4),
    paddingHorizontal: spacing.page,
  },
  forgotten: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: spacing.card,
    rowGap: grow(4),
    paddingHorizontal: spacing.page,
  },
  one: {
    maxWidth: "100%",
    minHeight: sizes.wideButton,
    flexDirection: "row",
    alignItems: "center",
    gap: grow(8),
  },
  name: { flexShrink: 1 },
}));
