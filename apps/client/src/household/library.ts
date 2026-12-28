import { isIsoDate, plainText, puzzleColour, puzzleName } from "@foyer/shared";
import { budgetPageId, everyKind, factsOfKind, kindAt } from "../budget/kinds";
import { hoursOfToday } from "../calendar/today-hours-at";
import type { Library, PageFacts } from "../frame/library";
import type { Step, Trail } from "../frame/trail";
import { habitsPageId } from "../habits/habits-paper";
import { OverAll, Tools } from "../moving/tools";
import { games } from "../puzzle/games";
import { gameAt, puzzlePageId } from "../puzzle/puzzle-at";
import type { KnownApps } from "../settings/connected-apps";
import { connectedApps } from "../settings/connected-apps-of-household";
import { connectionAt, settingsFacts, wayInSettings } from "../settings/pages";
import { useSettingsNeeds } from "../settings/settings-needs";
import { ToolsAcross } from "../writing/writing-tools";
import { calendarAt } from "./calendar-at";
import { clock } from "./clock";
import { dayTitle, monthName } from "./date-words";
import { tintLine } from "./found-line";
import { FoundRow } from "./found-row";
import type { Household } from "./household";
import { useRead } from "./household-context";
import { HouseholdPage } from "./household-page";
import { hueOfItem, linkedName } from "./item-facts";
import { findByMeaning } from "./meaning-of-household";
import { menuContentsIn } from "./menu-contents";
import type { OpenedLately } from "./opened-lately";
import { PageMark } from "./page-mark";
import { searchFor } from "./searching";
import { orderSpace } from "./space-order";
import type { HouseholdView } from "./view";

const places: Record<string, PageFacts> = {
  today: { name: "Today", hue: "today", seed: "today", kind: "place" },
  inbox: { name: "Inbox", hue: "inbox", seed: "inbox", kind: "place" },
  budget: { name: "Budget", hue: "ochre", seed: budgetPageId, kind: "place" },
  [habitsPageId]: { name: "Habits", hue: "habits", seed: habitsPageId, kind: "place" },
  [puzzlePageId]: { name: puzzleName, hue: puzzleColour, seed: puzzlePageId, kind: "item" },
};

/** The library without what writes in it. */
export type HouseholdLibrary = Omit<Library, "add" | "addSpace" | "addToInbox" | "bringBack">;

/** Everything the frame needs to know of a household's pages. A page's id is its item's, but for
 *  the places everyone has and Foyer's own pages, such as Settings. */
export function libraryOf(household: Household, opened: OpenedLately): HouseholdLibrary {
  const { view, connection } = household;
  return {
    connection,
    factsOf: (id, below) => factsIn(view.get(), id, below),
    useFacts: (id, below) => {
      useRead(connectedApps.known, (known) => connectionName(known, id));
      return useRead(view, (now) => factsIn(now, id, below));
    },
    wayTo: (id) => wayInSettings(id) ?? wayTo(view.get(), id),
    besideOf,
    isWhole,
    takesMore: (id) => id !== puzzlePageId && !isWhole(id),
    useMenu: (open, seen) => {
      const settingsNeeds = useSettingsNeeds(household, open);
      const contents = useRead(view, menuContentsIn, seen ? view.follow : view.followOnceStill);
      return { ...contents, settingsNeeds };
    },
    orderSpace: (id, after) => orderSpace(household, id, after),
    opened: () => opened.in(view.get()).map((id) => ({ id })),
    search: (typed) => searchFor(typed, view, findByMeaning),
    tintLine,
    Tools,
    Across: ToolsAcross,
    Over: OverAll,
    PageMark,
    Page: HouseholdPage,
    FoundRow,
  };
}

/** The page that stands beside a place on a wide screen while nothing is open from it, or null. */
export function besideOf(id: string): string | null {
  return id === "today" ? hoursOfToday : null;
}

/** Whether a page has the whole width beside the menu of a wide screen, as nothing should stand
 *  beside a puzzle that someone plays. */
export function isWhole(id: string): boolean {
  return gameAt(games, id) !== null;
}

function factsIn(view: HouseholdView, id: string, below?: string): PageFacts | null {
  if (id === hoursOfToday) return { ...places.today, name: "Today, hour by hour" } as PageFacts;
  const ofSettings = settingsFacts(id, connectionName(connectedApps.known.get(), id));
  return ofSettings ?? calendarFacts(id, below) ?? factsOf(view, id);
}

function connectionName({ apps }: KnownApps, pageId: string): string | undefined {
  const connectionId = connectionAt(pageId);
  if (connectionId === null) return undefined;
  return apps?.find(({ id }) => id === connectionId)?.name;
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
  const game = gameAt(games, id);
  if (game) return { name: game.name, hue: game.hue, seed: id, kind: "item" };
  const kindOfBudget = kindAt(id);
  if (kindOfBudget) return { ...kindOfBudget, seed: id, kind: "item" };
  const line = view.rows.line.get(id);
  if (line?.budgetKind) {
    const { hue } = factsOfKind(line.budgetKind);
    return { name: plainText(line.text) || "Heading", hue, seed: id, kind: "item" };
  }
  const item = view.item(id);
  if (!item || view.wayTo(id) === null) return null;
  const hue = item.budget ? factsOfKind(item.budget.kind).hue : hueOfItem(view, item);
  const kind = item.space ? "place" : "item";
  return { name: linkedName(view, id), hue, seed: id, kind };
}

function wayTo(view: HouseholdView, id: string): Trail | null {
  if (id === budgetPageId || kindAt(id)) return view.budget ? wayInBudget(view, id) : null;
  if (id === habitsPageId && !view.habits) return null;
  if (id === puzzlePageId) return view.puzzle ? wayToPuzzle : null;
  if (gameAt(games, id)) return view.puzzle ? [...wayToPuzzle, { id, way: "row" }] : null;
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
  const place: Step = { id: placeOf(view, root), way: "place" };
  return [place, ...above.map((each): Step => ({ id: each, way: "row" }))];
}

const wayToPuzzle: Trail = [
  { id: habitsPageId, way: "place" },
  { id: puzzlePageId, way: "row" },
];

function placeOf(view: HouseholdView, spaceId: string): string {
  if (spaceId === view.inbox?.id) return "inbox";
  return spaceId === view.habits?.id ? habitsPageId : spaceId;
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
