import { change, newId } from "@foyer/shared";
import { GoogleConnectionState } from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { SpaceKind } from "@foyer/shared/gen/foyer/documents/v1/space_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dayFacts } from "../src/calendar/day-facts";
import { messages } from "../src/frame/messages";
import { question } from "../src/frame/questions";
import { archiveSpace, bringBack } from "../src/household/archiving";
import { clock } from "../src/household/clock";
import { followPages } from "../src/household/follow-pages";
import { spaceName } from "../src/household/item-facts";
import { menuContentsIn } from "../src/household/menu-contents";
import { askToShare } from "../src/household/sharing";
import { orderSpace } from "../src/household/space-order";
import { Paper } from "../src/writing/paper";
import { PretendDevice, today } from "./pretend-device";

let device: PretendDevice;
let stop: () => void;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  device = await new PretendDevice("/").open();
  stop = followPages(device.household, device.places, device.opened);
});
afterEach(async () => {
  stop();
  messages.drop();
  question.set(null);
  await device.close();
  vi.useRealTimers();
});

const openPage = () => device.places.place.get().trail[0].id;
const names = () => device.view.spaces.map(({ id }) => spaceName(device.view, id));
const said = () => messages.shown.get()?.words;
const spaceOf = (id: string) => device.found(id)?.space;

/** Starts a space, and puts the caret in its title as its page does once it opens. */
function start(): { id: string; paper: Paper } {
  device.editor.addSpace();
  const id = openPage();
  const paper = new Paper(id, id);
  title({ id, paper });
  return { id, paper };
}

function title({ id, paper }: { id: string; paper: Paper }) {
  const name = device.found(id)?.title ?? "";
  device.editor.enter({ paper, id, parentId: "", isTitle: true }, name.length, name.length);
}

function rename(id: string, name: string) {
  const paper = new Paper(id, id);
  title({ id, paper });
  device.editor.type(id, name, name.length);
  device.editor.stop();
}

function make(name: string, shared = false): string {
  const spaceId = newId();
  device.make(change({ case: "spaceCreate", value: { spaceId, name, colour: "teal" } }));
  if (shared) device.make(change({ case: "spaceSetShared", value: { spaceId, shared } }));
  return spaceId;
}

function add(parentId: string, title: string, when?: { starts: string; timeZone: string }) {
  const itemId = newId();
  const dated = when ? { when: { ...when, ends: "" } } : {};
  const value = { itemId, parentId, position: "a1", title, task: true, ...dated };
  device.make(change({ case: "itemCreate", value }));
  return itemId;
}

describe("making a space", () => {
  it("opens an empty page only this person sees, in the first colour nobody uses", () => {
    const { id } = start();

    expect(spaceOf(id)).toMatchObject({ shared: false, colour: "terracotta" });
    expect(spaceName(device.view, id)).toBe("New space");
  });

  it("keeps it on the device until it has a name", () => {
    const waited = device.waiting;
    const { id } = start();
    expect(device.waiting).toBe(waited);

    device.type("Allotment");
    device.editor.stop();

    expect(device.waiting).toBeGreaterThan(waited);
    expect(device.found(id)?.title).toBe("Allotment");
  });

  it("is forgotten when its page is left without a name", () => {
    const waited = device.waiting;
    const { id } = start();

    device.editor.stop();
    device.places.goTo([{ id: "today", way: "place" }]);
    vi.advanceTimersByTime(1000);

    expect(device.found(id)).toBeUndefined();
    expect(device.waiting).toBe(waited);
  });

  it("is kept without a name once something is written in it", () => {
    const { id, paper } = start();

    device.editor.add(paper);
    device.type("Seeds");
    device.editor.stop();

    expect(names()).toContain("New space");
    expect(device.view.rowsIn(id)).toHaveLength(1);
  });

  it("numbers a name another space has", () => {
    const { id } = start();

    device.type("Home");
    device.editor.stop();

    expect(device.found(id)?.title).toBe("Home 2");
  });

  it("takes the colour, who sees it and whether done tasks show from before its name", () => {
    const { id } = start();

    device.editor.setSpaceColour(id, "moss");
    device.editor.setSpaceShared(id, true);
    device.editor.setSpaceShowDone(id, false);
    device.type("Allotment");
    device.editor.stop();

    expect(spaceOf(id)).toMatchObject({ colour: "moss", shared: true, showDone: false });
  });

  it("stays private when the connection is lost before it has a name", () => {
    const { id } = start();
    device.editor.setSpaceShared(id, true);

    device.drop();
    device.type("Allotment");
    device.editor.stop();

    expect(device.found(id)?.title).toBe("Allotment");
    expect(spaceOf(id)?.shared).toBe(false);
  });
});

describe("the name of a space", () => {
  it("changes as someone types it", () => {
    rename(device.home, "Our home");

    expect(device.found(device.home)?.title).toBe("Our home");
  });

  it("goes back to what it was when it's left empty", () => {
    rename(device.home, "");

    expect(device.found(device.home)?.title).toBe("Home");
  });

  it("goes back to what it was, and says why, when another space has it", () => {
    const garden = make("Garden");

    rename(garden, "home");

    expect(device.found(garden)?.title).toBe("Garden");
    expect(said()).toContain("“Home”");
  });

  it("stays, and says why, when taking back would leave it blank", () => {
    const garden = make("Garden");
    title({ id: garden, paper: new Paper(garden, garden) });
    for (const name of ["", "Plot"]) {
      device.editor.type(garden, name, name.length);
      vi.advanceTimersByTime(2_000);
    }
    device.editor.stop();

    device.editor.takeBack();

    expect(device.found(garden)?.title).toBe("Plot");
    expect(said()).toBe("A space’s name can’t be blank.");
  });
});

describe("the colour of a space", () => {
  it("changes to the one that's picked", () => {
    const garden = make("Garden");

    device.editor.setSpaceColour(garden, "plum");

    expect(spaceOf(garden)?.colour).toBe("plum");
  });
});

describe("the icon of a space", () => {
  it("changes to the one that's picked, and back to none", () => {
    const garden = make("Garden");

    device.editor.setSpaceIcon(garden, "flower-2");
    expect(device.found(garden)?.icon).toBe("flower-2");

    device.editor.setSpaceIcon(garden, null);
    expect(device.found(garden)?.icon).toBe("");
  });
});

describe("who sees a space", () => {
  it("can be everyone, and only its owner again while it's empty", () => {
    const garden = make("Garden");

    device.editor.setSpaceShared(garden, true);
    expect(spaceOf(garden)?.shared).toBe(true);
    device.editor.setSpaceShared(garden, false);
    expect(spaceOf(garden)?.shared).toBe(false);
  });

  it("waits for a connection, and says so", () => {
    const garden = make("Garden");
    device.drop();

    device.editor.setSpaceShared(garden, true);

    expect(spaceOf(garden)?.shared).toBe(false);
    expect(said()).toContain("offline");
  });
});

describe("an address that asks whether to share a space", () => {
  const asked = () => question.get();
  const open = (id: string) => askToShare(device.household, device.editor, id);

  it("shares it only once its owner says so", () => {
    const garden = make("Garden");
    add(garden, "Prune");

    open(garden);
    expect(asked()).toMatchObject({
      title: "Marta will see everything in “Garden”",
      words: "After that, it can’t be made private again.",
    });
    expect(spaceOf(garden)?.shared).toBe(false);

    asked()?.go.onPress();
    expect(spaceOf(garden)?.shared).toBe(true);
    expect(said()).toBe("“Garden” is shared with Marta");
  });

  it("asks for an empty one too, which can still be private again", () => {
    open(make("Garden"));

    expect(asked()?.words).toBe("Once something is in it, it can’t be made private again.");
  });

  it("asks nothing of one that's shared, archived, someone else's or not there", () => {
    const old = make("Old flat");
    device.make(change({ case: "spaceSetArchived", value: { spaceId: old, archived: true } }));
    const space = { kind: SpaceKind.ORDINARY, colour: "sage", ownerId: device.marta };
    const theirs = newId();
    device.send({ case: "item", value: { id: theirs, spaceId: theirs, title: "Theirs", space } });

    for (const id of [make("Garden", true), old, theirs, newId(), "today"]) open(id);

    expect(asked()).toBeNull();
  });
});

describe("archiving a space", () => {
  it("takes it out of the menu, goes to Today and can be undone", () => {
    const garden = make("Garden");
    device.places.goTo([{ id: garden, way: "place" }]);

    archiveSpace(device.editor, device.household, device.places, garden);
    expect(names()).not.toContain("Garden");
    expect(openPage()).toBe("today");
    expect(said()).toBe("“Garden” is archived, with everything in it");

    messages.take();
    expect(names()).toContain("Garden");
    expect(openPage()).toBe(garden);
  });

  it("takes what's in it off the calendar until it's brought back", () => {
    const garden = make("Garden");
    add(garden, "Prune", { starts: "2026-12-22", timeZone: "" });
    const inToday = () => dayFacts(device.view, clock.get(), today).tasks;
    expect(inToday()).toBe(1);

    archiveSpace(device.editor, device.household, device.places, garden);
    expect(inToday()).toBe(0);
    bringBack(device.editor, garden);

    expect(inToday()).toBe(1);
    expect(said()).toBeUndefined();
  });

  it("says what leaves Google Calendar only when it's on and something has a time to come", () => {
    const garden = make("Garden");
    add(garden, "Tree surgeon", { starts: "2026-12-29T10:00", timeZone: "Europe/Madrid" });
    archiveSpace(device.editor, device.household, device.places, garden);
    expect(said()).not.toContain("Google");
    bringBack(device.editor, garden);

    const state = GoogleConnectionState.CONNECTED;
    device.send(
      { case: "household", value: { currency: "USD", googleCalendar: true } },
      { case: "googleConnection", value: { memberId: device.alex, state } },
    );
    archiveSpace(device.editor, device.household, device.places, garden);
    expect(said()).toContain("leaves Google Calendar");
    bringBack(device.editor, garden);

    const attic = make("Attic");
    add(attic, "Sort the boxes", { starts: "2026-12-29", timeZone: "" });
    add(attic, "Roofer", { starts: "2026-12-01T10:00", timeZone: "Europe/Madrid" });
    archiveSpace(device.editor, device.household, device.places, attic);
    expect(said()).not.toContain("Google");
  });

  it("lets nobody change what's in it, and offers to bring it back", () => {
    const garden = make("Garden");
    const prune = add(garden, "Prune");
    archiveSpace(device.editor, device.household, device.places, garden);

    const value = { itemId: prune, title: "Prune the roses" };
    expect(device.make(change({ case: "itemSetTitle", value }))).toBe(false);
    expect(device.editor.canWrite(prune)).toBe(false);
    expect(said()).toBe("“Garden” is archived");

    messages.take();
    expect(device.editor.canWrite(prune)).toBe(true);
  });

  it("leaves its page when someone else archives it, and says so", () => {
    device.places.goTo([{ id: device.home, way: "place" }]);

    const space = { kind: SpaceKind.ORDINARY, shared: true, colour: "sage", archived: true };
    const { home: id } = device;
    device.send({ case: "item", value: { id, spaceId: id, title: "Home", space } });

    expect(openPage()).toBe("today");
    expect(said()).toBe("“Home” was archived");
  });

  it("keeps the page of an archived space open for someone who goes there", () => {
    const garden = make("Garden");
    archiveSpace(device.editor, device.household, device.places, garden);

    device.places.goTo([{ id: garden, way: "place" }]);

    expect(openPage()).toBe(garden);
  });
});

describe("the order of the spaces", () => {
  beforeEach(() => {
    make("Christmas");
    make("Garden");
    make("Kyoto trip");
  });
  const idOf = (name: string) =>
    device.view.everySpace.find(({ id }) => spaceName(device.view, id) === name)?.id ?? "";
  const put = (name: string, after: string | null) =>
    orderSpace(device.household, idOf(name), after && idOf(after));

  it("puts a space first, between two others, and last", () => {
    put("Home", null);
    put("Christmas", "Home");
    put("Garden", "Christmas");
    put("Kyoto trip", "Garden");
    expect(names()).toEqual(["Home", "Christmas", "Garden", "Kyoto trip"]);

    put("Garden", null);
    put("Home", "Kyoto trip");
    expect(names()).toEqual(["Garden", "Christmas", "Kyoto trip", "Home"]);
  });

  it("keeps an archived space's place for when it's back", () => {
    put("Home", null);
    put("Christmas", "Home");
    put("Garden", "Christmas");
    put("Kyoto trip", "Garden");
    archiveSpace(device.editor, device.household, device.places, idOf("Christmas"));
    put("Kyoto trip", "Home");

    bringBack(device.editor, idOf("Christmas"));

    expect(names().filter((name) => name !== "Kyoto trip")).toEqual([
      "Home",
      "Christmas",
      "Garden",
    ]);
  });
});

describe("the menu's spaces", () => {
  const inMenu = () => {
    const { shared, mine } = menuContentsIn(device.view);
    return { shared: shared.map(({ name }) => name), mine: mine.map(({ name }) => name) };
  };

  it("are the shared ones, and apart from them those only this person sees", () => {
    make("Kyoto trip");
    make("Garden", true);

    expect(inMenu()).toEqual({ shared: ["Home", "Garden"], mine: ["Kyoto trip"] });
  });

  it("leave out the Budget, which the menu has among its places", () => {
    const { hasBudget, shared, mine } = menuContentsIn(device.view);

    expect(hasBudget).toBe(true);
    expect([...shared, ...mine].map(({ id }) => id)).toEqual([device.home]);
  });

  it("have the icon someone picked, archived or not, and none that this app doesn't know", () => {
    const [garden, attic] = [make("Garden"), make("Attic")];
    const setIcon = (itemId: string, icon: string) =>
      device.make(change({ case: "itemSetIcon", value: { itemId, icon } }));
    setIcon(garden, "flower-2");
    setIcon(attic, "tent");
    device.editor.setSpaceArchived(attic, true);

    expect(menuContentsIn(device.view)).toMatchObject({
      shared: [{ name: "Home", icon: null }],
      mine: [{ name: "Garden", icon: "flower-2" }],
      archived: [{ name: "Attic", icon: "tent" }],
    });

    setIcon(garden, "from-a-later-app");

    expect(menuContentsIn(device.view).mine).toMatchObject([{ name: "Garden", icon: null }]);
  });

  it("go to the shared ones once they're shared", () => {
    const garden = make("Garden");

    device.editor.setSpaceShared(garden, true);

    expect(inMenu()).toEqual({ shared: ["Home", "Garden"], mine: [] });
  });

  it("are put in another order without changing that of the other ones", () => {
    make("Garden", true);
    make("Kyoto trip");
    const presents = make("Presents");

    orderSpace(device.household, presents, null);

    expect(inMenu()).toEqual({ shared: ["Home", "Garden"], mine: ["Presents", "Kyoto trip"] });
  });
});

describe("a link to a space", () => {
  const nameOfLine = (text: string) => {
    const lineId = newId();
    const place = { parentId: device.home, position: "a1", kind: LineKind.TEXT };
    device.make(change({ case: "lineCreate", value: { ...place, lineId, text } }));
    return device.editor.moves.nameOf(lineId);
  };

  it("says the space's name, by itself or among other words", () => {
    const garden = make("Garden");

    expect(nameOfLine(`[](item:${garden})`)).toBe("Garden");
    expect(nameOfLine(`Sort [](item:${device.inbox}) tonight`)).toBe("Sort Inbox tonight");
  });

  it("says the names of the Inbox and the Budget, which the app gives them", () => {
    expect(nameOfLine(`[](item:${device.inbox})`)).toBe("Inbox");
    expect(nameOfLine(`[](item:${device.budget})`)).toBe("Budget");
  });

  it("says that it's private or deleted when this person can't see the space", () => {
    expect(nameOfLine(`[](item:${newId()})`)).toBe("Private or deleted");
  });
});
