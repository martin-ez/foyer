import { isIsoDate } from "@foyer/shared";
import { useRef, useState } from "react";
import { BudgetItemPage } from "../budget/budget-item-page";
import { BudgetPage, HeadingPage, KindPage } from "../budget/budget-page";
import { budgetPageId, kindAt } from "../budget/kinds";
import { CalendarPage } from "../calendar/calendar-page";
import { ComingUp } from "../calendar/coming-up";
import { DayListPage } from "../calendar/day-list-page";
import { DayPage } from "../calendar/day-page";
import { PhoneCalendar } from "../calendar/phone-calendar";
import { TodayHours } from "../calendar/today-hours";
import { hoursOfToday } from "../calendar/today-hours-at";
import { useColumn } from "../frame/column";
import { Facts, FactsButton } from "../frame/facts";
import { useFrame } from "../frame/frame-context";
import { ItemPage, PlacePage } from "../frame/paper-page";
import { HabitPage } from "../habits/habit-page";
import { HabitsPage } from "../habits/habits-page";
import { habitsPageId } from "../habits/habits-paper";
import { SortAll } from "../moving/sort-all";
import { ItemMenu } from "../page-menu/item-menu";
import { SpaceMenu } from "../page-menu/space-menu";
import { GamePage } from "../puzzle/game-page";
import { games } from "../puzzle/games";
import { gameAt, puzzlePageId } from "../puzzle/puzzle-at";
import { PuzzlePage } from "../puzzle/puzzle-page";
import { ConnectedAppsPage } from "../settings/connected-apps-page";
import { ConnectionPage } from "../settings/connection-page";
import { LimitsPage } from "../settings/limits-page";
import { NewKeyPage } from "../settings/new-key-page";
import { OtherCalendarsPage } from "../settings/other-calendars-page";
import { connectionAt, settingsIds } from "../settings/pages";
import { PaintPage } from "../settings/paint-page";
import { SettingsPage } from "../settings/settings-page";
import { ShortcutPage } from "../settings/shortcut-page";
import { Document } from "../writing/document";
import { useCanWrite, useEditor, useOn, useTyped } from "../writing/editor-context";
import { Paper } from "../writing/paper";
import { TypingField } from "../writing/typing-field";
import { useClock } from "./clock";
import { whenWords } from "./date-words";
import { GoogleDescription } from "./google-description";
import { useHousehold, useRead, useView } from "./household-context";
import { hueOf, iconOfSpace, itemFacts, spaceName } from "./item-facts";
import { repeatWords } from "./repeat-words";
import { TodayPage } from "./today-page";

/** The page `id` of the household: a place everyone has, a day of the calendar, one of the Budget's
 *  or of Foyer's own, a space, or an item, such as a habit. */
export function HouseholdPage({ id }: { id: string }) {
  const inboxId = useView((view) => view.inbox?.id ?? null);
  const isBeside = useColumn() !== null;
  if (id === "today") return <TodayPage />;
  if (id === hoursOfToday) return <TodayHours />;
  if (id === "calendar") return isBeside ? <CalendarPage /> : <PhoneCalendar />;
  if (isIsoDate(id)) return isBeside ? <DayListPage day={id} /> : <DayPage day={id} />;
  if (id === settingsIds.settings) return <SettingsPage />;
  if (id === settingsIds.paint) return <PaintPage />;
  if (id === settingsIds.otherCalendars) return <OtherCalendarsPage />;
  if (id === settingsIds.shortcut) return <ShortcutPage />;
  if (id === settingsIds.connectedApps) return <ConnectedAppsPage />;
  if (id === settingsIds.newKey) return <NewKeyPage />;
  if (id === settingsIds.limits) return <LimitsPage />;
  const connectionId = connectionAt(id);
  if (connectionId !== null) return <ConnectionPage connectionId={connectionId} />;
  if (id === budgetPageId || kindAt(id)) return <PageOfBudget id={id} />;
  if (id === habitsPageId) return <PageOfHabits />;
  const game = gameAt(games, id);
  if (game) return <GamePage game={game} />;
  if (id === puzzlePageId) return <PuzzlePage />;
  const itemId = id === "inbox" ? inboxId : id;
  return itemId === null ? null : <PageOfItem key={itemId} itemId={itemId} pageId={id} />;
}

function PageOfBudget({ id }: { id: string }) {
  const budgetId = useView((view) => view.budget?.id ?? null);
  const kind = kindAt(id);
  if (budgetId === null) return null;
  return kind ? <KindPage budgetId={budgetId} kind={kind} /> : <BudgetPage budgetId={budgetId} />;
}

function PageOfHabits() {
  const habitsId = useView((view) => view.habits?.id ?? null);
  return habitsId === null ? null : <HabitsPage habitsId={habitsId} />;
}

function PageOfItem({ itemId, pageId }: { itemId: string; pageId: string }) {
  const [paper] = useState(() => new Paper(itemId, pageId));
  const found = useView((view) => {
    const item = view.item(itemId);
    const heading = view.rows.line.get(itemId);
    if (heading?.budgetKind) return { is: "heading", budgetId: heading.parentId } as const;
    if (item?.budget) return { is: "budgetItem" } as const;
    if (item?.habit) return { is: "habit" } as const;
    return item ? ({ is: item.space ? "space" : "item" } as const) : null;
  });
  const last = useRef(found);
  last.current = found ?? last.current;
  switch (last.current?.is) {
    case "heading":
      return <HeadingPage budgetId={last.current.budgetId} id={itemId} />;
    case "budgetItem":
      return <BudgetItemPage id={itemId} />;
    case "habit":
      return <HabitPage paper={paper} />;
    case "space":
      return <SpacePage paper={paper} />;
    default:
      return <OneItem paper={paper} />;
  }
}

function SpacePage({ paper }: { paper: Paper }) {
  const { id } = paper;
  const editor = useEditor();
  const household = useHousehold();
  const space = useView((view) => {
    const isInbox = id === view.inbox?.id;
    const item = view.item(id);
    const name = isInbox ? spaceName(view, id) : (item?.title ?? "");
    return { name, hue: hueOf(view, id), isInbox, isArchived: item?.space?.archived === true };
  });
  const at = { paper, id, parentId: "", isTitle: true };
  const typed = useTyped(id);
  const writer = useRead(household.writers, (writers) => writers.get(id) ?? null);
  const canWrite = useCanWrite(id, useOn(at) !== null, writer) && !space.isInbox;
  const name = typed ?? writer?.typed?.text ?? space.name;
  const waitsForName = editor.isNewSpace(id) && name.trim() === "";
  const hasMenu = !space.isInbox && !space.isArchived && !waitsForName;
  return (
    <PlacePage
      seed={paper.pageId}
      name={name}
      hue={space.hue}
      nameless="Name this space"
      end={hasMenu ? <SpaceMenu spaceId={id} /> : undefined}
      field={
        canWrite ? (
          <TypingField at={at} shown={name} kind="placeTitle" label="Name of this space" />
        ) : undefined
      }
    >
      {space.isInbox ? <SortAll paper={paper} /> : null}
      <ComingUp paper={paper} asRows={space.isInbox} />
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
    const words = [dates ?? "", repeatWords(item, clock.today)].filter(Boolean);
    const { spaceId, parentId } = item;
    const space = {
      id: spaceId,
      name: spaceName(view, spaceId),
      hue: hueOf(view, spaceId),
      icon: iconOfSpace(view, spaceId),
    };
    return { ...facts, words, parentId, space, isInbox: spaceId === view.inbox?.id };
  });
  const last = useRef(found);
  last.current = found ?? last.current;
  const isOn = useOn({ paper, id, isTitle: true }) !== null;
  const typed = useTyped(id);
  const writer = useRead(household.writers, (writers) => writers.get(id) ?? null);
  const canWrite = useCanWrite(id, isOn, writer) && found !== null;
  const item = last.current;
  if (!item) return null;
  const { hue, mark, task, occurrence, space } = item;
  const at = { paper, id, parentId: item.parentId, isTitle: true };
  const name = typed ?? writer?.typed?.text ?? item.name;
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
      end={<ItemMenu at={at} task={task} space={space} />}
      {...(item.tickedBy === null ? {} : { tickedBy: household.penOf(item.tickedBy) })}
      {...(task ? { onTick: () => editor.tick(id, occurrence, item.tickedBy === null) } : {})}
      facts={
        <Facts
          when={
            <FactsButton onPress={() => editor.openFor(at, "date")}>
              {item.words.length > 0 ? item.words : "Add a date"}
            </FactsButton>
          }
          space={
            <FactsButton
              tab={space.hue}
              onPress={() => places.goTo([{ id: item.isInbox ? "inbox" : space.id, way: "place" }])}
            >
              {space.name || "No name"}
            </FactsButton>
          }
        />
      }
    >
      <GoogleDescription itemId={id} />
      <Document paper={paper} />
    </ItemPage>
  );
}
