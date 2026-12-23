import { isIsoDate } from "@foyer/shared/documents";
import { useRef, useState } from "react";
import { ComingUp } from "../calendar/coming-up";
import { DayPage } from "../calendar/day-page";
import { MonthPage } from "../calendar/month-page";
import { Words } from "../design/words";
import { Facts, FactsButton } from "../frame/facts";
import { useFrame } from "../frame/frame-context";
import { ItemPage, PlacePage } from "../frame/paper-page";
import { useStore } from "../frame/store";
import { LimitsPage } from "../settings/limits-page";
import { settingsIds } from "../settings/pages";
import { PaintPage } from "../settings/paint-page";
import { SettingsPage } from "../settings/settings-page";
import { Document } from "../writing/document";
import { useEditor, useOn } from "../writing/editor-context";
import { Paper } from "../writing/paper";
import { TypingField } from "../writing/typing-field";
import { useClock } from "./clock";
import { repeatWords, whenWords } from "./date-words";
import { useHousehold, useRead, useView } from "./household-context";
import { hueOf, itemFacts, spaceName } from "./item-facts";
import { TodayPage } from "./today-page";

/** The page `id` of the household: a place everyone has, a day of the calendar, one of Settings'
 *  own, a space, or an item. */
export function HouseholdPage({ id }: { id: string }) {
  const inboxId = useView((view) => view.inbox?.id ?? null);
  if (id === "today") return <TodayPage />;
  if (id === "calendar") return <MonthPage />;
  if (isIsoDate(id)) return <DayPage day={id} />;
  if (id === settingsIds.settings) return <SettingsPage />;
  if (id === settingsIds.paint) return <PaintPage />;
  if (id === settingsIds.limits) return <LimitsPage />;
  const itemId = id === "inbox" ? inboxId : id;
  return itemId === null ? null : <PageOfItem key={itemId} itemId={itemId} pageId={id} />;
}

function PageOfItem({ itemId, pageId }: { itemId: string; pageId: string }) {
  const [paper] = useState(() => new Paper(itemId, pageId));
  const isSpace = useView((view) => view.item(itemId)?.space !== undefined);
  return isSpace ? <SpacePage paper={paper} /> : <OneItem paper={paper} />;
}

function SpacePage({ paper }: { paper: Paper }) {
  const space = useView((view) => {
    const name = spaceName(view, paper.id) || "No name";
    return { name, hue: hueOf(view, paper.id) };
  });
  const seed = paper.pageId;
  return (
    <PlacePage seed={seed} name={space.name} hue={space.hue}>
      <ComingUp paper={paper} />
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
      <Document paper={paper} />
    </ItemPage>
  );
}
