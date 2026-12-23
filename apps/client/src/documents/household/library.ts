import type { Item } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import type { Library, PageFacts } from "../frame/library";
import type { Step, Trail } from "../frame/trail";
import { Tools } from "../moving/tools";
import { OpenedPictures } from "../pictures/opened-picture";
import { settingsFacts, wayInSettings } from "../settings/pages";
import { useSettingsNeeds } from "../settings/settings-needs";
import { clock } from "./clock";
import { FoundRow } from "./found-row";
import type { Household } from "./household";
import { useRead } from "./household-context";
import { HouseholdPage } from "./household-page";
import { hueOf, itemFacts } from "./item-facts";
import { isOnToday } from "./today";
import type { HouseholdView } from "./view";

const places: Record<string, PageFacts> = {
  today: { name: "Today", hue: "today", seed: "today", kind: "place" },
  calendar: { name: "Calendar", hue: "calendar", seed: "cal", kind: "place" },
  inbox: { name: "Inbox", hue: "inbox", seed: "inbox", kind: "place" },
};

/** Everything the frame needs to know of a household's pages. A page's id is its item's, but for
 *  the places everyone has and Settings' own pages. */
export function libraryOf(household: Household): Omit<Library, "add"> {
  const { view, connection } = household;
  const isLeft = (item: Item, now: HouseholdView) =>
    item.task && itemFacts(now, item, { clock: clock.get(), since: Date.now() }).tickedBy === null;
  return {
    connection,
    factsOf: (id) => settingsFacts(id) ?? factsOf(view.get(), id),
    wayTo: (id) => wayInSettings(id) ?? wayTo(view.get(), id),
    useMenu: (open) => {
      const settingsNeeds = useSettingsNeeds(connection, open);
      const contents = useRead(view, (now) => {
        const items = [...now.rows.item.values()];
        const inInbox = now.inbox ? now.rowsIn(now.inbox.id) : [];
        return {
          leftToday: items.filter(
            (item) => item.task && isOnToday(now, item, clock.get()) && isLeft(item, now),
          ).length,
          inInbox: inInbox.filter((row) => row.is === "item" && isLeft(row.item, now)).length,
          spaces: now.spaces.map((space) => ({
            id: space.id,
            name: space.title,
            hue: hueOf(now, space.id),
            mine: !space.space?.shared,
          })),
        };
      });
      return { ...contents, settingsNeeds };
    },
    opened: () => household.opened.filter((id) => wayTo(view.get(), id)),
    search: (words) => {
      const asked = words.toLowerCase();
      const found = [...view.get().rows.item.values()].filter(({ title }) =>
        title.toLowerCase().includes(asked),
      );
      return found.slice(0, longestSearch).map(({ id }) => id);
    },
    Tools,
    Over: OpenedPictures,
    Page: HouseholdPage,
    Found: FoundRow,
  };
}

const longestSearch = 50;

function factsOf(view: HouseholdView, id: string): PageFacts | null {
  if (id in places) return places[id] ?? null;
  const item = view.item(id);
  if (!item || view.wayTo(id) === null) return null;
  const hue = hueOf(view, item.spaceId);
  const kind = item.space ? "place" : "item";
  return { name: item.title || "No name", hue, seed: id, kind };
}

function wayTo(view: HouseholdView, id: string): Trail | null {
  if (id in places) return [{ id, way: "place" }];
  const [root, ...above] = view.wayTo(id) ?? [];
  if (root === undefined) return null;
  const place: Step = { id: root === view.inbox?.id ? "inbox" : root, way: "place" };
  return [place, ...above.map((each): Step => ({ id: each, way: "row" }))];
}
