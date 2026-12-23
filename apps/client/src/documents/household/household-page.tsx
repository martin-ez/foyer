import { addDays } from "@foyer/shared/documents";
import { useRef, useState } from "react";
import { View } from "react-native";
import { BudgetItemPage } from "../budget/budget-item-page";
import { BudgetPage, HeadingPage, KindPage } from "../budget/budget-page";
import { budgetPageId, kindAt } from "../budget/kinds";
import { stylesFrom } from "../design/design";
import { Words } from "../design/words";
import { EmptyPlace } from "../frame/empty-place";
import { Facts, FactsButton } from "../frame/facts";
import { useFrame } from "../frame/frame-context";
import { ItemPage, PlacePage } from "../frame/paper-page";
import { useStore } from "../frame/store";
import { NotSentPage } from "../not-sent/not-sent-page";
import { NotSentRow } from "../not-sent/not-sent-row";
import { notSentId } from "../not-sent/page";
import { LimitsPage } from "../settings/limits-page";
import { OtherCalendarsPage } from "../settings/other-calendars-page";
import { settingsIds } from "../settings/pages";
import { PaintPage } from "../settings/paint-page";
import { SettingsPage } from "../settings/settings-page";
import { Document } from "../writing/document";
import { useEditor, useOn } from "../writing/editor-context";
import { Paper } from "../writing/paper";
import { TypingField } from "../writing/typing-field";
import { useClock } from "./clock";
import { dayWords, longDayWords, monthWords, repeatWords, whenWords } from "./date-words";
import { ListedItem } from "./found-row";
import { GoogleDescription } from "./google-description";
import { useHousehold, useRead, useView } from "./household-context";
import { hueOf, itemFacts, spaceName } from "./item-facts";
import { comingDays, onToday } from "./today";

/** The page `id` of the household: a place everyone has, one of the Budget's or of Foyer's own, a
 *  space, or an item. */
export function HouseholdPage({ id }: { id: string }) {
  const inboxId = useView((view) => view.inbox?.id ?? null);
  if (id === "today") return <Today />;
  if (id === "calendar") return <Calendar />;
  if (id === settingsIds.settings) return <SettingsPage />;
  if (id === settingsIds.paint) return <PaintPage />;
  if (id === settingsIds.otherCalendars) return <OtherCalendarsPage />;
  if (id === settingsIds.limits) return <LimitsPage />;
  if (id === notSentId) return <NotSentPage />;
  if (id === budgetPageId || kindAt(id)) return <PageOfBudget id={id} />;
  const itemId = id === "inbox" ? inboxId : id;
  return itemId === null ? null : <PageOfItem key={itemId} itemId={itemId} pageId={id} />;
}

function Today() {
  const clock = useClock();
  const [since] = useState(Date.now);
  const ids = useView((view) => onToday(view.asPlanned, clock, since));
  return (
    <PlacePage seed="today" name="Today" hue="today" beside={longDayWords(clock.today)}>
      <NotSentRow />
      {ids.map((id) => (
        <ListedItem key={id} id={id} list="today" since={since} />
      ))}
      {ids.length === 0 ? <EmptyPlace place="today" /> : null}
    </PlacePage>
  );
}

const daysAhead = 60;

function Calendar() {
  const clock = useClock();
  const [since] = useState(Date.now);
  const days = useView(({ asPlanned }) =>
    comingDays(asPlanned, clock, addDays(clock.today, daysAhead)),
  );
  const styles = useStyles();
  const [month = ""] = monthWords(clock.today).split(" ");
  return (
    <PlacePage seed="cal" name={month} hue="calendar">
      {days.map(({ day, ids }) => (
        <View key={day}>
          <Words kind="smallHeading" role="heading" aria-level={3} style={styles.heading}>
            {dayWords(day, clock.today)}
          </Words>
          {ids.map((id) => (
            <ListedItem key={id} id={id} list="today" since={since} />
          ))}
        </View>
      ))}
      {days.length === 0 ? (
        <Words kind="text" tone="label" style={styles.words}>
          Nothing with a date yet.
        </Words>
      ) : null}
    </PlacePage>
  );
}

function PageOfBudget({ id }: { id: string }) {
  const budgetId = useView((view) => view.budget?.id ?? null);
  const kind = kindAt(id);
  if (budgetId === null) return null;
  return kind ? <KindPage budgetId={budgetId} kind={kind} /> : <BudgetPage budgetId={budgetId} />;
}

function PageOfItem({ itemId, pageId }: { itemId: string; pageId: string }) {
  const [paper] = useState(() => new Paper(itemId, pageId));
  const found = useView((view) => {
    const item = view.item(itemId);
    const heading = view.rows.line.get(itemId);
    if (heading?.budgetKind) return { is: "heading", budgetId: heading.parentId } as const;
    if (item?.budget) return { is: "budgetItem" } as const;
    return item ? ({ is: item.space ? "space" : "item" } as const) : null;
  });
  const last = useRef(found);
  last.current = found ?? last.current;
  switch (last.current?.is) {
    case "heading":
      return <HeadingPage budgetId={last.current.budgetId} id={itemId} />;
    case "budgetItem":
      return <BudgetItemPage id={itemId} />;
    case "space":
      return <SpacePage paper={paper} />;
    default:
      return <OneItem paper={paper} />;
  }
}

function SpacePage({ paper }: { paper: Paper }) {
  const space = useView((view) => {
    const name = spaceName(view, paper.id) || "No name";
    return { name, hue: hueOf(view, paper.id) };
  });
  const seed = paper.pageId;
  return (
    <PlacePage seed={seed} name={space.name} hue={space.hue}>
      <Document paper={paper} />
    </PlacePage>
  );
}

function OneItem({ paper }: { paper: Paper }) {
  const { id } = paper;
  const clock = useClock();
  const editor = useEditor();
  const household = useHousehold();
  const { places } = useFrame();
  const found = useView((view) => {
    const item = view.item(id);
    if (!item) return null;
    const facts = itemFacts(view, item, { clock, since: paper.since });
    const dates = facts.when && whenWords(facts.when, clock, true);
    const words = [dates, repeatWords(item.repeat)].filter(Boolean).join(" · ");
    const { spaceId, parentId } = item;
    const space = { id: spaceId, name: spaceName(view, spaceId), hue: hueOf(view, spaceId) };
    return { ...facts, words, parentId, space, isInbox: spaceId === view.inbox?.id };
  });
  const last = useRef(found);
  last.current = found ?? last.current;
  const on = useOn(id);
  const writer = useRead(household.writers, (writers) => writers.get(id) ?? null);
  const isOnline = useStore(household.connection.online);
  const item = last.current;
  if (!item) return null;
  const { hue, mark, task, occurrence, space } = item;
  const at = { paper, id, parentId: item.parentId, isTitle: true };
  const isOn = on?.isTitle === true;
  const name = isOn ? on.text : (writer?.typed?.text ?? item.name);
  const canWrite = found !== null && (isOn || writer === null) && (isOnline || editor.canWrite(id));
  return (
    <ItemPage
      id={id}
      name={name}
      hue={hue}
      mark={mark}
      nameless={task ? "What needs doing?" : "What is it?"}
      field={
        canWrite ? <TypingField at={at} shown={name} kind="itemTitle" label="Title" /> : undefined
      }
      onMark={() => editor.openFor(at, "icon")}
      {...(item.tickedBy === null ? {} : { tickedBy: household.penOf(item.tickedBy) })}
      {...(task ? { onTick: () => editor.tick(id, occurrence, item.tickedBy === null) } : {})}
      facts={
        <Facts>
          <FactsButton onPress={() => editor.openFor(at, "date")}>
            {item.words || "Add a date"}
          </FactsButton>
          <Words kind="facts">in</Words>
          <FactsButton
            tab={space.hue}
            onPress={() => places.goTo([{ id: item.isInbox ? "inbox" : space.id, way: "place" }])}
          >
            {space.name || "No name"}
          </FactsButton>
        </Facts>
      }
    >
      <GoogleDescription itemId={id} />
      <Document paper={paper} />
    </ItemPage>
  );
}

const useStyles = stylesFrom(({ spacing }) => ({
  words: { paddingVertical: spacing.text, paddingHorizontal: spacing.page },
  heading: {
    paddingTop: spacing.heading,
    paddingBottom: spacing.close,
    paddingHorizontal: spacing.page,
  },
}));
