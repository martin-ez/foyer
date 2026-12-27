import { useRef } from "react";
import { Pressable, View } from "react-native";
import type { Hue } from "../design/colours";
import { stylesFrom } from "../design/design";
import { HabitMark } from "../design/habit-mark";
import { HabitPaint } from "../design/habit-paint";
import { RollingNumber } from "../design/rolling-number";
import { Words } from "../design/words";
import { Facts, FactsButton } from "../frame/facts";
import { useFrame } from "../frame/frame-context";
import { ItemPage } from "../frame/paper-page";
import { useSaidAsItChanges } from "../frame/said-as-it-changes";
import { useStore } from "../frame/store";
import { useClock } from "../household/clock";
import { whenWords } from "../household/date-words";
import { GoogleDescription } from "../household/google-description";
import { useHousehold, useRead, useView } from "../household/household-context";
import { itemFacts, spaceName } from "../household/item-facts";
import { repeatWords } from "../household/repeat-words";
import { HabitMenu } from "../page-menu/habit-menu";
import { Document } from "../writing/document";
import { useCanWrite, useEditor, useOn, useTyped } from "../writing/editor-context";
import type { Paper } from "../writing/paper";
import { habitHint } from "../writing/row";
import { TypingField } from "../writing/typing-field";
import { DayOfQuilt } from "./day-of-quilt";
import { countSaid, type HabitFacts, habitFacts } from "./habit-facts";
import { habitsPageId } from "./habits-paper";
import { doneOn, namesTogether, quiltOf } from "./quilt";
import { quiltDay } from "./quilt-at";
import { Quilt } from "./quilt-view";

/** The page of a habit: the quilt with its own pieces standing out, whether it was done on the day
 *  outlined there, how long it's been kept up, and what's written on the page. One that was deleted
 *  says when, and keeps only its days. */
export function HabitPage({ paper }: { paper: Paper }) {
  const { id } = paper;
  const clock = useClock();
  const { today } = clock;
  const editor = useEditor();
  const household = useHousehold();
  const { places } = useFrame();
  const day = useStore(quiltDay) ?? today;
  const found = useView((view) => {
    const facts = habitFacts(view, id, { day, today });
    const item = view.item(id);
    if (!facts || !item) return null;
    const { mark, when } = itemFacts(view, item, { clock, since: paper.since });
    const dates = when ? whenWords(when, clock, true) : "";
    const words = [dates, repeatWords(item, today)].filter(Boolean);
    return { ...facts, mark, words, parentId: item.parentId, place: spaceName(view, item.spaceId) };
  });
  const last = useRef(found);
  last.current = found ?? last.current;
  const isOn = useOn({ paper, id, isTitle: true }) !== null;
  const typed = useTyped(id);
  const writer = useRead(household.writers, (writers) => writers.get(id) ?? null);
  const mayType = useCanWrite(id, isOn, writer) && found !== null;
  const habit = last.current;
  if (!habit) return null;
  const { hue, mark, words, place, deletedIn } = habit;
  const at = { paper, id, parentId: habit.parentId, isTitle: true };
  const name = typed ?? writer?.typed?.text ?? habit.name;
  const goesOn = deletedIn === null;
  return (
    <ItemPage
      id={id}
      name={name}
      hue={hue}
      mark={mark}
      nameless={habitHint}
      field={
        mayType && goesOn ? (
          <TypingField at={at} shown={name} kind="itemTitle" label="Title" />
        ) : undefined
      }
      end={<HabitMenu at={at} />}
      {...(goesOn ? { onMark: () => editor.openFor(at, "icon") } : {})}
      facts={
        <Facts
          when={
            goesOn ? (
              <FactsButton onPress={() => editor.openFor(at, "date")}>
                {words.length > 0 ? words : "Add a date"}
              </FactsButton>
            ) : (
              <DeletedIn month={deletedIn} />
            )
          }
          space={
            <FactsButton
              tab={hue}
              onPress={() => places.goTo([{ id: habitsPageId, way: "place" }])}
            >
              {place}
            </FactsButton>
          }
        />
      }
    >
      <Quilt label={`${name || "This habit"} in the quilt`} only={id} />
      <DayOfQuilt day={day} />
      <OnDay habit={habit} day={day} />
      {goesOn ? <Kept id={id} hue={hue} /> : null}
      {goesOn ? <GoogleDescription itemId={id} /> : null}
      {goesOn ? <Document paper={paper} /> : null}
    </ItemPage>
  );
}

function DeletedIn({ month }: { month: string }) {
  const styles = useStyles();
  return <Words kind="facts" style={styles.deleted}>{`Deleted in ${month}`}</Words>;
}

function OnDay({ habit, day }: { habit: HabitFacts; day: string }) {
  const editor = useEditor();
  const household = useHousehold();
  const { today } = useClock();
  const styles = useStyles();
  const { id, icon, hue, tickedBy, deletedIn } = habit;
  const others = useView((view) => {
    const done = doneOn(quiltOf(view, today), day).filter((each) => each.id !== id);
    return namesTogether(done.map(({ name }) => name));
  });
  const isDone = tickedBy !== null;
  const says = isDone
    ? "Done"
    : day !== today
      ? "Not ticked"
      : deletedIn === null
        ? "Not yet"
        : "Deleted";
  const also = others ? `Also ${others}` : "";
  const shown = (
    <>
      <HabitMark
        id={id}
        icon={icon}
        hue={hue}
        tickedBy={isDone ? household.penOf(tickedBy) : null}
      />
      <View style={styles.says}>
        <Words kind="item">{says}</Words>
        {also ? <Words kind="explanation">{also}</Words> : null}
      </View>
    </>
  );
  if (deletedIn !== null) return <View style={styles.onDay}>{shown}</View>;
  const name = habit.name || "No name";
  return (
    <Pressable
      role="button"
      aria-label={[`${isDone ? "Untick" : "Tick"} ${name}`, says, also].filter(Boolean).join(". ")}
      onPress={() => editor.tick(id, day, !isDone)}
      style={styles.onDay}
    >
      {shown}
    </Pressable>
  );
}

function Kept({ id, hue }: { id: string; hue: Hue }) {
  const { today } = useClock();
  const styles = useStyles();
  const kept = useView((view) => countSaid(view, id, today));
  const isDone = useView((view) => view.ticksOf(id).some(({ occurrence }) => occurrence === today));
  const words = kept ? [`${kept.number} ${kept.says}`, ...kept.more].join(". ") : "";
  const said = useSaidAsItChanges(words);
  if (!kept) return <View style={styles.noneKept} />;
  return (
    <View {...said} style={styles.kept}>
      <HabitPaint id={id} hue={hue} reach={isDone ? kept.reach : null} on="count" />
      <RollingNumber number={kept.number} kind="habitCountLarge" />
      <View style={styles.keptSays}>
        <Words kind="habitUnitLarge">{kept.says}</Words>
        {kept.more.map((line) => (
          <Words key={line} kind="habitTotal">
            {line}
          </Words>
        ))}
      </View>
    </View>
  );
}

const useStyles = stylesFrom(({ grow, sizes, spacing }) => ({
  deleted: { paddingVertical: spacing.close, paddingHorizontal: spacing.close + 2 },
  onDay: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.mark,
    minHeight: sizes.habit,
    paddingHorizontal: spacing.page,
  },
  says: { flex: 1, minWidth: 0 },
  kept: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    alignContent: "center",
    columnGap: spacing.heading,
    minHeight: sizes.habitCount,
    marginTop: grow(4),
    marginBottom: spacing.beside,
    paddingHorizontal: spacing.page,
  },
  keptSays: { flexShrink: 1 },
  noneKept: { height: spacing.beside },
}));
