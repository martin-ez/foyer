import { isIsoDate, onToday, plainText } from "@foyer/shared/documents";
import { budgetPageId, everyKind, factsOfKind, kindAt } from "../budget/kinds";
import type { Library, MenuContents, PageFacts } from "../frame/library";
import type { Step, Trail } from "../frame/trail";
import { OverAll, Tools } from "../moving/tools";
import { settingsFacts, wayInSettings } from "../settings/pages";
import { useSettingsNeeds } from "../settings/settings-needs";
import { ToolsAcross } from "../writing/writing-tools";
import { bringBack } from "./archiving";
import { calendarAt } from "./calendar-at";
import { clock } from "./clock";
import { dayTitle, monthName } from "./date-words";
import { tintLine } from "./found-line";
import { FoundRow } from "./found-row";
import type { Household } from "./household";
import { useRead } from "./household-context";
import { HouseholdPage } from "./household-page";
import { hueOf, spaceName } from "./item-facts";
import type { OpenedLately } from "./opened-lately";
import { PageMark } from "./page-mark";
import { searchIn } from "./searching";
import { orderSpace } from "./space-order";
import { toSort } from "./to-sort";
import type { HouseholdView } from "./view";

/** The page of the hours of today, which stands beside Today. */
export const hoursOfToday = "hours-of-today";

const places: Record<string, PageFacts> = {
  today: { name: "Today", hue: "today", seed: "today", kind: "place" },
  inbox: { name: "Inbox", hue: "inbox", seed: "inbox", kind: "place" },
  budget: { name: "Budget", hue: "ochre", seed: budgetPageId, kind: "place" },
};

/** The library without what writes in it. */
export type HouseholdLibrary = Omit<Library, "add" | "addSpace" | "addToInbox">;

/** Everything the frame needs to know of a household's pages. A page's id is its item's, but for
 *  the places everyone has and Foyer's own pages, such as Settings. */
export function libraryOf(household: Household, opened: OpenedLately): HouseholdLibrary {
  const { view, connection } = household;
  return {
    connection,
    factsOf: (id, below) => factsIn(view.get(), id, below),
    useFacts: (id, below) => useRead(view, (now) => factsIn(now, id, below)),
    wayTo: (id) => wayInSettings(id) ?? wayTo(view.get(), id),
    besideOf,
    useMenu: (open, seen) => {
      const settingsNeeds = useSettingsNeeds(household, open);
      const contents = useRead(view, menuContentsIn, seen ? view.follow : view.followOnceStill);
      return { ...contents, settingsNeeds };
    },
    orderSpace: (id, after) => orderSpace(household, id, after),
    bringBack: (id) => bringBack(household, id),
    opened: () => opened.in(view.get()).map((id) => ({ id })),
    search: (words) => searchIn(view.get(), clock.get(), words),
    tintLine,
    Tools,
    Across: ToolsAcross,
    Over: OverAll,
    PageMark,
    Page: HouseholdPage,
    FoundRow,
  };
}

function menuContentsIn({ asPlanned: now }: HouseholdView): Omit<MenuContents, "settingsNeeds"> {
  const at = clock.get();
  return {
    leftToday: onToday(now, at).filter(({ item, tick }) => item.task && !tick).length,
    inInbox: toSort(now, at).length,
    spaces: [
      ...(now.budget
        ? [{ id: budgetPageId, name: "Budget", hue: "ochre" as const, stays: true }]
        : []),
      ...now.spaces.map((space) => ({
        id: space.id,
        name: spaceName(now, space.id),
        hue: hueOf(now, space.id),
        mine: !space.space?.shared,
        stays: space.title === "",
      })),
    ],
    archived: now.everySpace
      .filter(({ space }) => space?.archived)
      .map(({ id }) => ({ id, name: spaceName(now, id), hue: hueOf(now, id) })),
  };
}

/** The page that stands beside a place on a wide screen while nothing is open from it, or null. */
export function besideOf(id: string): string | null {
  return id === "today" ? hoursOfToday : null;
}

function factsIn(view: HouseholdView, id: string, below?: string): PageFacts | null {
  if (id === hoursOfToday) return { ...places.today, name: "Today, hour by hour" } as PageFacts;
  return settingsFacts(id) ?? calendarFacts(id, below) ?? factsOf(view, id);
}

const calendar = { hue: "calendar", seed: "cal", kind: "place" } as const;

function calendarFacts(id: string, below = ""): PageFacts | null {
  if (isIsoDate(id)) return { ...calendar, name: dayTitle(id) };
  if (id !== "calendar") return null;
  const { today } = clock.get();
  const day = isIsoDate(below) ? below : (calendarAt.get().day ?? today);
  return { ...calendar, name: monthName(day, today).name };
}

function factsOf(view: HouseholdView, id: string): PageFacts | null {
  if (id in places) return places[id] ?? null;
  const kindOfBudget = kindAt(id);
  if (kindOfBudget) return { ...kindOfBudget, seed: id, kind: "item" };
  const line = view.rows.line.get(id);
  if (line?.budgetKind) {
    const { hue } = factsOfKind(line.budgetKind);
    return { name: plainText(line.text) || "Heading", hue, seed: id, kind: "item" };
  }
  const item = view.item(id);
  if (!item || view.wayTo(id) === null) return null;
  const hue = item.budget ? factsOfKind(item.budget.kind).hue : hueOf(view, item.spaceId);
  const kind = item.space ? "place" : "item";
  const name = item.space ? spaceName(view, id) : item.title || "No name";
  return { name, hue, seed: id, kind };
}

function wayTo(view: HouseholdView, id: string): Trail | null {
  if (id === budgetPageId || kindAt(id)) return view.budget ? wayInBudget(view, id) : null;
  if (id in places || id === "calendar") return [{ id, way: "place" }];
  if (isIsoDate(id)) {
    return [
      { id: "calendar", way: "place" },
      { id, way: "row" },
    ];
  }
  const [root, ...above] = view.wayTo(id) ?? [];
  if (root === undefined) return null;
  if (root === view.budget?.id) return wayInBudget(view, above[0] ?? budgetPageId);
  const place: Step = { id: root === view.inbox?.id ? "inbox" : root, way: "place" };
  return [place, ...above.map((each): Step => ({ id: each, way: "row" }))];
}

function wayInBudget({ rows }: HouseholdView, id: string): Trail {
  const { budgetKind = 0 } = rows.line.get(id) ?? {};
  const kind = everyKind.find((each) => each.kind === budgetKind);
  const steps = [...(kind ? [kind.id] : []), ...(id === budgetPageId ? [] : [id])];
  return [
    { id: budgetPageId, way: "place" },
    ...steps.map((each): Step => ({ id: each, way: "row" })),
  ];
}
