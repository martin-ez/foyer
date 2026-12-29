import { puzzleName } from "@foyer/shared";
import { memo, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { stylesFrom } from "../design/design";
import { HabitMark } from "../design/habit-mark";
import { HabitRowPaint, type PaintedCount } from "../design/habit-paint";
import { Picture } from "../design/picture";
import { RollingNumber } from "../design/rolling-number";
import { useWidestWord, WholeWords } from "../design/whole-words";
import { Words } from "../design/words";
import { useFrame } from "../frame/frame-context";
import { useClock } from "../household/clock";
import { useHousehold, useRead, useView } from "../household/household-context";
import { itemFacts } from "../household/item-facts";
import { puzzlePageId } from "../puzzle/puzzle-at";
import { useEditor, useOn } from "../writing/editor-context";
import { DatedRow } from "../writing/row";
import { useRowParts } from "../writing/row-pieces";
import { RowPlace, type RowViews } from "../writing/row-place";
import { useGoesOnAside } from "./goes-on-aside";
import { type HabitFacts, habitFacts, numberOf, paintedCountOf } from "./habit-facts";
import type { HabitsPaper } from "./habits-paper";

/** A habit in the list of someone's Habits, with how many days or weeks in a row they did it. All of
 *  it ticks the habit for today, but for the arrow, which opens its page. */
export const HabitRow = memo(function HabitRow({ paper, id }: Row) {
  const isOn = useOn({ paper, id, isTitle: false }) !== null;
  return isOn ? <TypedRow paper={paper} id={id} /> : <RowForToday paper={paper} id={id} />;
});

type Row = { paper: HabitsPaper; id: string };

function RowForToday({ paper, id }: Row) {
  const { today } = useClock();
  const facts = useView((view) => habitFacts(view, id, { day: today, today }));
  const number = useView((view) => numberOf(view, id, today));
  const painted = useView((view) => paintedCountOf(view, id, today));
  const writer = useRead(useHousehold().writers, (all) => all.get(id) ?? null);
  const parts = useRowParts(id);
  if (!facts) return null;
  const at = { paper, id, parentId: paper.id, isTitle: false };
  const inRow = number ? `, ${number.number} ${number.unit} in a row` : "";
  return (
    <RowPlace at={at} parts={parts} writer={writer}>
      <TickedRow
        facts={{ ...facts, name: writer?.typed?.text ?? facts.name }}
        day={today}
        parts={parts}
        says={inRow}
        painted={painted}
      >
        {number ? <InRow {...number} /> : null}
      </TickedRow>
    </RowPlace>
  );
}

/** A habit someone did on another day than today, which it unticks. One they deleted since says when
 *  that was. */
export const DoneRow = memo(function DoneRow({ id, day }: { id: string; day: string }) {
  const { today } = useClock();
  const styles = useStyles();
  const facts = useView((view) => habitFacts(view, id, { day, today }));
  const parts = useRowParts(id);
  if (!facts) return null;
  const { deletedIn } = facts;
  return (
    <View ref={parts.row}>
      <TickedRow
        facts={facts}
        day={day}
        parts={parts}
        says={deletedIn ? `, deleted in ${deletedIn}` : ""}
        painted={null}
      >
        {deletedIn ? (
          <Words kind="habitUnit" tone="label" style={styles.deleted}>
            {`Deleted in\n${deletedIn}`}
          </Words>
        ) : null}
      </TickedRow>
    </View>
  );
});

/** The daily puzzle, before the other habits of a day. All of it opens today's puzzle, which ticks
 *  itself once it's solved. On today, it says how many days or weeks in a row it was. */
export function PuzzleRow({ day }: { day: string }) {
  const { today } = useClock();
  const { open, prepare } = useFrame();
  const household = useHousehold();
  const styles = useStyles();
  const facts = useView((view) => view.puzzle && habitFacts(view, view.puzzle.id, { day, today }));
  const number = useView((view) =>
    view.puzzle && day === today ? numberOf(view, view.puzzle.id, today) : null,
  );
  const painted = useView((view) =>
    view.puzzle && day === today ? paintedCountOf(view, view.puzzle.id, today) : null,
  );
  const parts = useRowParts(puzzlePageId);
  const fades = useGoesOnAside();
  const widest = useWidestWord(puzzleName, "item");
  if (!facts) return null;
  const { id, name, icon, hue, number: inAll, tickedBy } = facts;
  const isDone = tickedBy !== null;
  const inRow = number ? `, ${number.number} ${number.unit} in a row` : "";
  return (
    <View ref={parts.row} style={styles.row}>
      <HabitRowPaint id={id} hue={hue} count={painted} still fades={fades} />
      <Pressable
        ref={parts.opens}
        role="button"
        aria-label={`Open ${name}, ${isDone ? "solved" : "not solved yet"}${inRow}`}
        onPressIn={() => prepare(puzzlePageId, "row")}
        onPress={() => open(puzzlePageId, "row")}
        style={styles.ticks}
      >
        <HabitMark
          ref={parts.mark}
          id={id}
          icon={icon}
          hue={hue}
          number={inAll}
          tickedBy={isDone ? household.penOf(tickedBy) : null}
        />
        <WholeWords words={name} kind="item" style={[styles.name, { flexBasis: widest }]}>
          {(shown) => (
            <Words ref={parts.name} kind="item">
              {shown}
            </Words>
          )}
        </WholeWords>
        {number ? <InRow {...number} /> : null}
        <View style={styles.arrow}>
          <Picture icon="open" size={20} line="icon" tone="strong" />
        </View>
      </Pressable>
    </View>
  );
}

function TickedRow({
  facts,
  day,
  parts,
  says,
  painted,
  children,
}: {
  facts: HabitFacts;
  day: string;
  parts: RowViews;
  /** What screen readers say after its name. */
  says: string;
  painted: PaintedCount | null;
  /** What's between its name and the arrow. */
  children: ReactNode;
}) {
  const editor = useEditor();
  const household = useHousehold();
  const { open, prepare } = useFrame();
  const styles = useStyles();
  const { id, icon, hue, number, tickedBy } = facts;
  const name = facts.name || "No name";
  const isDone = tickedBy !== null;
  const fades = useGoesOnAside();
  const widest = useWidestWord(name, "item");
  return (
    <View style={styles.row}>
      <HabitRowPaint id={id} hue={hue} count={painted} fades={fades} />
      <Pressable
        role="button"
        aria-label={`${isDone ? "Untick" : "Tick"} ${name}${says}`}
        onPress={() => editor.tick(id, day, !isDone)}
        style={styles.ticks}
      >
        <HabitMark
          ref={parts.mark}
          id={id}
          icon={icon}
          hue={hue}
          number={number}
          tickedBy={isDone ? household.penOf(tickedBy) : null}
        />
        <WholeWords words={name} kind="item" style={[styles.name, { flexBasis: widest }]}>
          {(shown) => (
            <Words ref={parts.name} kind="item">
              {shown}
            </Words>
          )}
        </WholeWords>
        {children}
      </Pressable>
      <Pressable
        ref={parts.opens}
        role="button"
        aria-label={`Open ${name}`}
        onPressIn={() => prepare(id, "row")}
        onPress={() => open(id, "row")}
        style={styles.arrow}
      >
        <Picture icon="open" size={20} line="icon" tone="strong" />
      </Pressable>
    </View>
  );
}

function InRow({ number, unit }: { number: number; unit: string }) {
  const styles = useStyles();
  return (
    <View style={styles.count}>
      <RollingNumber number={number} kind="habitCount" />
      <Words kind="habitUnit" style={styles.unit}>
        {unit}
      </Words>
    </View>
  );
}

function TypedRow({ paper, id }: Row) {
  const clock = useClock();
  const facts = useView((view) => {
    const item = view.item(id);
    if (!item) return null;
    const ring = { mark: { kind: "ring" } as const, task: true };
    return { ...itemFacts(view, item, { clock, since: paper.since }), ...ring };
  });
  if (!facts) return null;
  const inList = { place: id, parentId: paper.id, isToCome: false, overAt: null };
  return <DatedRow paper={paper} item={{ ...facts, ...inList }} />;
}

const useStyles = stylesFrom(({ grow, sizes, spacing }) => ({
  row: { flexDirection: "row", alignItems: "center", minHeight: sizes.habit },
  ticks: {
    flex: 1,
    minWidth: 0,
    minHeight: sizes.habit,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    alignContent: "center",
    columnGap: spacing.mark,
    paddingLeft: spacing.page,
  },
  name: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
  count: { flexDirection: "row", alignItems: "center", gap: grow(7), marginLeft: "auto" },
  unit: { minWidth: grow(40) },
  deleted: { marginLeft: "auto", textAlign: "right" },
  arrow: {
    width: sizes.touch,
    height: sizes.touch,
    marginLeft: spacing.close,
    marginRight: spacing.beside,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: sizes.touch,
  },
}));
