import { change, changeIcon, changeTick, moveAll, newId, occurrencesBetween } from "@foyer/shared";
import { RepeatFrom } from "@foyer/shared/gen/foyer/documents/v1/item_pb";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { holdMoving } from "../src/design/stillness";
import { messages } from "../src/frame/messages";
import { addToInbox } from "../src/household/adding";
import { archiveSpace, bringBack } from "../src/household/archiving";
import { deletePage } from "../src/household/deleting";
import { followPages } from "../src/household/follow-pages";
import { moveOnCalendar } from "../src/household/moving";
import { Paper } from "../src/writing/paper";
import { PretendDevice, today } from "./pretend-device";

const pause = 2_000;

let device: PretendDevice;
let paper: Paper;

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  device = await new PretendDevice("/").open();
  device.places.goTo([{ id: device.home, way: "place" }]);
  paper = new Paper(device.home, device.home);
  device.editor.shown(paper);
});
afterEach(async () => {
  messages.drop();
  await device.close();
  vi.useRealTimers();
});

const canTakeBack = () => device.editor.canTakeBack.get();
const typing = () => {
  const on = device.editor.on.get();
  return on?.typing ? on.text : null;
};
const names = () =>
  device.view
    .rowsIn(device.home)
    .map((row) => (row.is === "item" ? `task ${row.item.title}` : row.line.text));

function write(...lines: string[]) {
  device.editor.add(paper);
  for (const [at, line] of lines.entries()) {
    if (at > 0) device.editor.press("Enter", false);
    device.type(line);
    vi.advanceTimersByTime(pause);
  }
}

function writeIn(parentId: string, text: string) {
  const value = { lineId: newId(), parentId, position: "z", kind: LineKind.TEXT, text };
  device.make(change({ case: "lineCreate", value }));
}

describe("taking back what was done", () => {
  it("can be done from the first thing typed until it's all taken back, and typing goes on", () => {
    device.editor.add(paper);
    expect(canTakeBack()).toBe(false);
    write("Rake the leaves", "Oil the shears");
    expect(canTakeBack()).toBe(true);

    device.editor.takeBack();
    expect(canTakeBack()).toBe(true);
    expect(typing()).toBe("");
    device.editor.takeBack();

    expect(canTakeBack()).toBe(false);
    expect(typing()).toBe("");
    device.editor.stop();
    expect(names()).toEqual([]);
  });

  it("has nothing to do for a letter that was typed and erased at once", () => {
    write("Rake");
    device.editor.takeBack();
    device.type("x");
    const { id = "" } = device.editor.on.get() ?? {};
    device.editor.type(id, "", 0);

    expect(canTakeBack()).toBe(false);
  });

  it("can't be done again once a message's Undo did it", () => {
    const itemId = newId();
    const place = { parentId: device.home, position: "a5" };
    device.make(change({ case: "itemCreate", value: { itemId, title: "Rake", ...place } }));
    device.tap(paper, itemId);
    const on = device.editor.on.get();
    if (on) device.editor.deleteOn(on);
    expect(canTakeBack()).toBe(true);
    messages.take();

    expect(names()).toEqual(["task Rake"]);
    expect(canTakeBack()).toBe(false);
  });

  it("goes on in an empty line, in the same place, when the row someone was on goes", () => {
    write("Rake", "Oil", "Sweep");
    const [, oil] = device.view.rowsIn(device.home);
    device.tap(paper, oil?.id ?? "");
    device.editor.type(oil?.id ?? "", "", 0);
    device.editor.makeTask(true);
    device.editor.takeBack();

    expect(typing()).toBe("");
    device.type("Mow");
    device.editor.stop();
    expect(names()).toEqual(["Rake", "Mow", "Sweep"]);
  });

  it("leaves nothing behind when nothing is typed in that empty line", () => {
    write("Rake", "Oil");
    const { id = "" } = device.editor.on.get() ?? {};
    device.editor.type(id, "", 0);
    device.editor.makeTask(true);
    device.editor.takeBack();
    device.editor.stop();

    expect(names()).toEqual(["Rake"]);
  });

  describe("with a / typed on a new line", () => {
    const list = () => device.editor.slash.get();

    it.each(["/", "/hea", "/ding"])("takes %j away first, and leaves the line empty", (typed) => {
      write("Rake");
      device.editor.press("Enter", false);
      device.type(typed);
      device.editor.takeBack();

      expect(typing()).toBe("");
      expect(list()).toBeNull();
      device.editor.takeBack();
      device.editor.stop();
      expect(names()).toEqual([]);
    });

    it("can be done when nothing was done before", () => {
      device.editor.add(paper);
      device.type("/");
      expect(canTakeBack()).toBe(true);

      device.editor.takeBack();
      expect(canTakeBack()).toBe(false);
      expect(typing()).toBe("");
      expect(device.waiting).toBe(0);
      device.editor.stop();
      expect(names()).toEqual([]);
    });

    it("opens the list again for another /, in a new task too", () => {
      device.editor.add(paper);
      device.editor.makeTask(true);
      device.type("/");
      device.editor.takeBack();
      device.type("/");

      expect(list()).not.toBeNull();
    });

    it("takes it away once the list was closed", () => {
      write("Rake");
      device.editor.press("Enter", false);
      device.type("/");
      device.editor.press("Escape", false);
      device.editor.takeBack();
      device.editor.stop();

      expect(names()).toEqual(["Rake"]);
    });

    it("takes it away once the caret is elsewhere", () => {
      write("Rake");
      device.editor.press("Enter", false);
      device.type("/");
      device.editor.stop();
      expect(names()).toEqual(["Rake", "/"]);

      device.editor.takeBack();
      expect(names()).toEqual(["Rake"]);
    });

    it("takes it away after the line that Return started under it", () => {
      write("Rake", "/ding", "Oil");
      device.editor.takeBack();
      device.editor.takeBack();
      device.editor.stop();

      expect(names()).toEqual(["Rake"]);
    });

    it("puts it back together when Return parted it", () => {
      write("Rake", "/ding");
      const { id = "" } = device.editor.on.get() ?? {};
      device.editor.choose(id, 3, 3);
      device.editor.press("Enter", false);
      expect(names()).toEqual(["Rake", "/di", "ng"]);

      device.editor.takeBack();
      device.editor.stop();
      expect(names()).toEqual(["Rake", "/ding"]);
    });

    it("leaves it there when a message's Undo takes back something else", () => {
      write("Rake");
      const on = device.editor.on.get();
      if (on) device.editor.deleteOn(on);
      device.editor.add(paper);
      device.type("/");
      messages.take();

      expect(typing()).toBe("/");
      device.editor.stop();
      expect(names()).toEqual(["Rake", "/"]);
    });

    it("goes with the rest of the line when it turns out to be words", () => {
      write("Rake", "/2 of the leaves");
      device.editor.takeBack();
      device.editor.stop();

      expect(names()).toEqual(["Rake"]);
    });
  });

  describe("with a new line turned into something else", () => {
    const { HEADING, BULLET } = LineKind;
    const looks = () =>
      device.view
        .rowsIn(device.home)
        .map((row) => (row.is === "item" ? "task" : `${LineKind[row.line.kind]} ${row.line.text}`));

    function choose(typed: string) {
      device.type(typed);
      device.editor.press("Enter", false);
    }
    function pick(kind: LineKind.HEADING | LineKind.BULLET) {
      device.editor.openPanel("type");
      device.editor.turn(kind);
      device.editor.closePanel();
    }

    it.each([
      ["a heading from the list", () => choose("/hea"), "HEADING "],
      ["a task from the list", () => choose("/task"), "task"],
      ["a heading from the toolbar", () => pick(HEADING), "HEADING "],
      ["a task from the toolbar", () => device.editor.makeTask(true), "task"],
    ])("makes %s text again first, and typing goes on there", (_, turn, look) => {
      write("Rake");
      device.editor.press("Enter", false);
      turn();
      expect(looks()).toEqual(["TEXT Rake", look]);

      device.editor.takeBack();
      expect(looks()).toEqual(["TEXT Rake", "TEXT "]);
      expect(typing()).toBe("");
      device.type("Oil");
      device.editor.stop();
      expect(looks()).toEqual(["TEXT Rake", "TEXT Oil"]);
    });

    it("then takes back what was done before it", () => {
      write("Rake");
      device.editor.press("Enter", false);
      choose("/hea");
      device.editor.takeBack();
      device.editor.takeBack();
      device.editor.stop();

      expect(names()).toEqual([]);
      expect(canTakeBack()).toBe(false);
    });

    it("goes back one kind at a time", () => {
      write("Rake");
      device.editor.press("Enter", false);
      pick(HEADING);
      device.editor.makeTask(true);
      pick(BULLET);

      const seen = [0, 1, 2].map(() => {
        device.editor.takeBack();
        return looks().at(-1);
      });
      expect(seen).toEqual(["task", "HEADING ", "TEXT "]);
      expect(names()[0]).toBe("Rake");
    });

    it.each(["Enter", "Backspace"])("makes it a bullet again after %s ended the list", (key) => {
      device.editor.add(paper);
      pick(BULLET);
      device.type("Rake");
      device.editor.press("Enter", false);
      device.editor.press(key, false);
      expect(looks()).toEqual(["BULLET Rake", "TEXT "]);

      device.editor.takeBack();
      expect(looks()).toEqual(["BULLET Rake", "BULLET "]);
    });

    it("makes it a task again after it stopped being one", () => {
      write("Rake");
      device.editor.makeTask(true);
      device.editor.press("Enter", false);
      device.editor.makeTask(false);
      expect(looks()).toEqual(["task", "TEXT "]);

      device.editor.takeBack();
      expect(looks()).toEqual(["task", "task"]);
    });

    it("takes a date it was given away first", () => {
      device.editor.add(paper);
      device.editor.makeTask(true);
      device.editor.openPanel("date");
      device.editor.setWhen({ starts: today, ends: "", timeZone: "" });
      const { id = "" } = device.editor.on.get() ?? {};
      expect(device.found(id)?.when?.starts).toBe(today);

      device.editor.takeBack();
      expect(device.found(id)?.when).toBeUndefined();
      expect(looks()).toEqual(["task"]);
      device.editor.takeBack();
      expect(looks()).toEqual(["TEXT "]);
    });

    it("takes the words typed in it away first", () => {
      write("Rake");
      device.editor.press("Enter", false);
      choose("/hea");
      device.type("Shed");

      device.editor.takeBack();
      expect(looks()).toEqual(["TEXT Rake", "HEADING "]);
      device.editor.takeBack();
      expect(looks()).toEqual(["TEXT Rake", "TEXT "]);
      device.editor.takeBack();
      device.editor.stop();
      expect(names()).toEqual([]);
    });

    it("makes a task a bullet again once the words typed in it were taken away", () => {
      write("Rake");
      device.editor.press("Enter", false);
      pick(BULLET);
      device.editor.makeTask(true);
      device.type("Oil");
      vi.advanceTimersByTime(pause);
      expect(names()).toEqual(["Rake", "task Oil"]);

      device.editor.takeBack();
      device.editor.takeBack();
      expect(looks()).toEqual(["TEXT Rake", "BULLET "]);
      expect(typing()).toBe("");
    });

    it("makes it text again before it takes away a / that was there already", () => {
      write("Rake");
      device.editor.press("Enter", false);
      device.type("/");
      pick(HEADING);
      expect(looks()).toEqual(["TEXT Rake", "HEADING /"]);

      device.editor.takeBack();
      expect(looks()).toEqual(["TEXT Rake", "TEXT /"]);
      device.editor.takeBack();
      expect(looks()).toEqual(["TEXT Rake", "TEXT "]);
    });

    it("can be done when nothing was done before, and sends nothing", () => {
      device.editor.add(paper);
      choose("/hea");
      expect(canTakeBack()).toBe(true);

      device.editor.takeBack();
      expect(looks()).toEqual(["TEXT "]);
      expect(canTakeBack()).toBe(false);
      expect(device.waiting).toBe(0);
    });

    it("has nothing to take back for the kind it was already", () => {
      device.editor.add(paper);
      device.editor.turn(LineKind.TEXT);

      expect(canTakeBack()).toBe(false);
    });

    it("forgets it once the line is left after its words were taken back", () => {
      write("Rake");
      device.editor.press("Enter", false);
      choose("/hea");
      device.type("Shed");
      device.editor.takeBack();
      device.editor.stop();
      expect(looks()).toEqual(["TEXT Rake"]);

      device.editor.takeBack();
      expect(looks()).toEqual([]);
    });

    it("still brings back a line whose words were erased before it was left", () => {
      write("Rake");
      device.editor.press("Enter", false);
      choose("/hea");
      device.type("Shed");
      vi.advanceTimersByTime(pause);
      const { id = "" } = device.editor.on.get() ?? {};
      device.editor.type(id, "", 0);
      device.editor.stop();
      expect(looks()).toEqual(["TEXT Rake"]);

      device.editor.takeBack();
      expect(looks()).toEqual(["TEXT Rake", "HEADING Shed"]);
    });

    it("forgets it once the line is left without words", () => {
      write("Rake");
      device.editor.press("Enter", false);
      choose("/hea");
      device.editor.stop();
      device.editor.takeBack();

      expect(messages.shown.get()).toBeNull();
      expect(names()).toEqual([]);
    });
  });

  describe("with an empty line that went out of an item", () => {
    const { TEXT, BULLET, NUMBER } = LineKind;

    function look(parentId = device.home): unknown[] {
      return device.view
        .rowsIn(parentId)
        .map((row) =>
          row.is === "line"
            ? `${LineKind[row.line.kind]} ${row.line.text}`
            : [`task ${row.item.title}`, ...look(row.id)],
        );
    }
    function writeInside(kind: LineKind.TEXT | LineKind.BULLET | LineKind.NUMBER = TEXT) {
      write("Rake");
      device.editor.makeTask(true);
      device.editor.press("Enter", false);
      device.editor.makeTask(false);
      device.type("Oil");
      vi.advanceTimersByTime(pause);
      if (kind !== TEXT) device.editor.turn(kind);
      device.editor.putInside();
      device.editor.press("Enter", false);
    }

    it("puts it back inside first, and typing goes on there", () => {
      writeInside();
      device.editor.press("Enter", false);
      expect(look()).toEqual([["task Rake", "TEXT Oil"], ["task "]]);

      device.editor.takeBack();
      expect(look()).toEqual([["task Rake", "TEXT Oil", "TEXT "]]);
      expect(typing()).toBe("");
      device.type("Sweep");
      device.editor.stop();
      expect(look()).toEqual([["task Rake", "TEXT Oil", "TEXT Sweep"]]);
    });

    it.each([
      ["Enter", BULLET, "BULLET"],
      ["Backspace", BULLET, "BULLET"],
      ["Enter", NUMBER, "NUMBER"],
      ["Backspace", NUMBER, "NUMBER"],
    ] as const)("makes it what it was after %s took out kind %i", (key, kind, name) => {
      writeInside(kind);
      device.editor.press(key, false);
      expect(look()).toEqual([["task Rake", `${name} Oil`], ["task "]]);

      device.editor.takeBack();
      expect(look()).toEqual([["task Rake", `${name} Oil`, `${name} `]]);
      expect(typing()).toBe("");
    });

    it("then takes back what was done before it", () => {
      writeInside();
      device.editor.press("Enter", false);
      device.editor.takeBack();
      device.editor.takeBack();
      device.editor.stop();

      expect(look()).toEqual([["task Rake"], "TEXT Oil"]);
    });

    it("takes the words typed in it away first", () => {
      writeInside(BULLET);
      device.editor.press("Enter", false);
      device.type("Sweep");
      vi.advanceTimersByTime(pause);
      expect(look()).toEqual([["task Rake", "BULLET Oil"], ["task Sweep"]]);

      device.editor.takeBack();
      expect(look()).toEqual([["task Rake", "BULLET Oil"], ["task "]]);
      device.editor.takeBack();
      expect(look()).toEqual([["task Rake", "BULLET Oil", "BULLET "]]);
      expect(typing()).toBe("");
      const { id } = device.editor.on.get() ?? {};
      expect(paper.rows(device.view)[0]?.inside.map(({ row }) => row.id)).toContain(id);
      device.type("Mow");
      device.editor.stop();
      expect(look()).toEqual([["task Rake", "BULLET Oil", "BULLET Mow"]]);
    });

    it("goes between two rows that share a position, and back inside", () => {
      writeInside();
      const place = { parentId: device.home, position: "z" };
      const { parentId: rake = "" } = device.editor.on.get() ?? {};
      device.make(
        change({
          case: "itemCreate",
          value: { itemId: newId(), title: "Mow", task: true, ...place },
        }),
        change({
          case: "itemCreate",
          value: { itemId: newId(), title: "Dig", task: true, ...place },
        }),
        change({ case: "move", value: { id: rake, ...place } }),
      );
      const before = look();
      device.editor.press("Enter", false);
      const names = look().map((row) => (Array.isArray(row) ? row[0] : row));
      expect(names[names.indexOf("task Rake") + 1]).toBe("task ");

      device.editor.takeBack();
      expect(look()).toEqual(before);
      expect(typing()).toBe("");
    });

    it("sends nothing", () => {
      writeInside();
      const { waiting } = device;
      device.editor.press("Enter", false);
      device.editor.takeBack();
      device.editor.press("Enter", false);
      device.editor.stop();

      expect(device.waiting).toBe(waiting);
    });

    it("forgets it once the line is left without words", () => {
      writeInside();
      device.editor.press("Enter", false);
      device.editor.stop();
      expect(look()).toEqual([["task Rake", "TEXT Oil"]]);
      messages.drop();

      device.editor.takeBack();
      expect(messages.shown.get()).toBeNull();
      expect(look()).toEqual([["task Rake"], "TEXT Oil"]);
    });
  });

  it("forgets an empty line started above another once it's left", () => {
    write("Rake");
    const { id = "" } = device.editor.on.get() ?? {};
    device.editor.choose(id, 0, 0);
    device.editor.press("Enter", false);
    const [above] = device.view.rowsIn(device.home);
    device.tap(paper, above?.id ?? "");
    device.editor.stop();
    expect(names()).toEqual(["Rake"]);

    device.editor.takeBack();
    expect(names()).toEqual([]);
  });

  it("takes a / away from an empty line that was there already, and closes the list", () => {
    write("Rake", "Oil");
    const { id = "" } = device.editor.on.get() ?? {};
    device.editor.type(id, "", 0);
    vi.advanceTimersByTime(pause);
    device.type("/hea");
    expect(device.editor.slash.get()).not.toBeNull();
    device.editor.takeBack();

    expect(typing()).toBe("");
    expect(device.editor.slash.get()).toBeNull();
    device.editor.takeBack();
    expect(typing()).toBe("Oil");
  });
});

describe("taking back what was done while something moves", () => {
  let rake: string;
  let stopMoving: () => void;

  beforeEach(() => {
    rake = newId();
    const place = { parentId: device.home, position: "a5" };
    device.editor.make(
      change({ case: "itemCreate", value: { itemId: rake, title: "Rake", ...place } }),
    );
    stopMoving = holdMoving();
  });
  afterEach(() => stopMoving());

  const icon = () => device.found(rake)?.icon;
  const setIcon = (value: string) =>
    device.editor.make(change({ case: "itemSetIcon", value: { itemId: rake, icon: value } }));

  function martaSets(values: { icon?: string; title?: string }) {
    const item = device.found(rake);
    if (!item) throw new Error("There's no rake.");
    device.send({ case: "item", value: { ...item, ...values } });
  }

  it("keeps what someone else changed on the same item", () => {
    martaSets({ icon: "leaf" });
    expect(icon()).toBe("");
    device.editor.make(change({ case: "itemSetTask", value: { itemId: rake, task: true } }));
    device.editor.takeBack();

    expect(device.found(rake)?.task).toBe(false);
    expect(icon()).toBe("leaf");
  });

  it("puts back what someone else had just set, not what was shown", () => {
    martaSets({ icon: "leaf" });
    setIcon("house");
    device.editor.takeBack();

    expect(icon()).toBe("leaf");
  });

  it("leaves something that someone else has renamed since, and says so", () => {
    martaSets({ title: "Rake the leaves" });
    device.editor.takeBack();

    expect(names()).toEqual(["task Rake the leaves"]);
    expect(messages.shown.get()?.words).toContain("changed since");
  });
});

describe("taking back how a space is set", () => {
  let garden: string;
  let page: Paper;

  beforeEach(() => {
    garden = newId();
    const value = { spaceId: garden, name: "Garden", colour: "teal" };
    device.make(change({ case: "spaceCreate", value }));
    open(garden);
  });

  const said = () => messages.shown.get()?.words;
  const spaceOf = (id: string) => device.found(id)?.space;
  const goToTitle = () => device.editor.goToRow(page, null, 99);

  function open(id: string) {
    page = new Paper(id, id);
    device.places.goTo([{ id, way: "place" }]);
    device.editor.shown(page);
  }

  function start(): string {
    device.editor.addSpace();
    const [{ id }] = device.places.place.get().trail;
    page = new Paper(id, id);
    device.editor.shown(page);
    return id;
  }

  function writeLine(words: string) {
    device.editor.add(page);
    device.type(words);
    vi.advanceTimersByTime(pause);
  }

  function lineFromElsewhere() {
    const line = { id: newId(), parentId: garden, spaceId: garden, position: "a1" };
    device.send({ case: "line", value: { ...line, kind: LineKind.TEXT, text: "Seeds" } });
  }

  it("puts the colour back, and then what was written before it", () => {
    writeLine("Prune the roses");
    goToTitle();
    device.editor.setSpaceColour(garden, "plum");

    device.editor.takeBack();
    expect(spaceOf(garden)?.colour).toBe("teal");
    expect(device.view.rowsIn(garden)).toHaveLength(1);
    device.editor.takeBack();
    device.editor.stop();

    expect(device.view.rowsIn(garden)).toHaveLength(0);
    expect(canTakeBack()).toBe(false);
  });

  it("puts the icon back, and then a row emptied before it", () => {
    writeLine("Oil");
    const { id = "" } = device.editor.on.get() ?? {};
    device.editor.type(id, "", 0);
    vi.advanceTimersByTime(pause);
    device.editor.stop();
    device.editor.setSpaceIcon(garden, "tent");

    device.editor.takeBack();
    expect(device.found(garden)?.icon).toBe("");
    device.editor.takeBack();
    device.editor.stop();

    expect(device.view.rowsIn(garden)).toMatchObject([{ line: { text: "Oil" } }]);
  });

  it("has nothing to take back when the colour or the icon it has is picked again", () => {
    device.editor.setSpaceColour(garden, "teal");
    device.editor.setSpaceIcon(garden, null);

    expect(canTakeBack()).toBe(false);
  });

  it("leaves a colour picked since, says so, and goes on to what came before", () => {
    device.editor.setSpaceColour(device.home, "moss");
    device.editor.setSpaceColour(garden, "plum");
    const since = { spaceId: garden, colour: "ochre" };
    device.make(change({ case: "spaceSetColour", value: since }));

    device.editor.takeBack();
    expect(spaceOf(garden)?.colour).toBe("ochre");
    expect(said()).toContain("changed since");
    device.editor.takeBack();

    expect(spaceOf(device.home)?.colour).toBe("sage");
  });

  it("makes an empty space private again, or shared again", () => {
    device.editor.setSpaceShared(garden, true);
    device.editor.takeBack();
    expect(spaceOf(garden)?.shared).toBe(false);

    device.editor.setSpaceShared(garden, true);
    device.editor.setSpaceShared(garden, false);
    device.editor.takeBack();
    expect(spaceOf(garden)?.shared).toBe(true);
  });

  it("shows a space's done tasks again, or hides them again", () => {
    device.editor.setSpaceShowDone(garden, false);
    device.editor.takeBack();
    expect(spaceOf(garden)?.showDone).toBe(true);

    device.editor.setSpaceShowDone(garden, false);
    device.editor.setSpaceShowDone(garden, true);
    device.editor.takeBack();
    expect(spaceOf(garden)?.showDone).toBe(false);
  });

  it("keeps a space that holds something shared, says why, and goes on to what came before", () => {
    writeLine("Prune the roses");
    goToTitle();
    device.editor.setSpaceShared(garden, true);

    device.editor.takeBack();
    expect(spaceOf(garden)?.shared).toBe(true);
    expect(said()).toBe("“Garden” has something in it, so Undo can’t change who sees it");
    device.editor.takeBack();
    device.editor.stop();

    expect(device.view.rowsIn(garden)).toHaveLength(0);
  });

  it("never shares again what came into a space since it was made private", () => {
    device.editor.setSpaceShared(garden, true);
    device.editor.setSpaceShared(garden, false);
    lineFromElsewhere();

    device.editor.takeBack();

    expect(spaceOf(garden)?.shared).toBe(false);
    expect(said()).toContain("has something in it");
  });

  it("doesn't count a new line nobody has typed in, where typing goes on", () => {
    goToTitle();
    device.editor.setSpaceShared(garden, true);
    device.editor.press("Enter", false);

    device.editor.takeBack();

    expect(spaceOf(garden)?.shared).toBe(false);
    expect(typing()).toBe("");
  });

  it("doesn't count a line whose words were just taken back, where typing goes on", () => {
    device.editor.setSpaceShared(garden, true);
    writeLine("Prune the roses");
    device.editor.takeBack();
    device.editor.takeBack();
    expect(spaceOf(garden)?.shared).toBe(false);
    expect(typing()).toBe("");
  });

  it.each([
    ["a space", () => garden],
    ["a new space", start],
  ])("takes a / on a new line of %s away first, and then who sees it", (_, spaceShown) => {
    const id = spaceShown();
    device.editor.setSpaceShared(id, true);
    device.editor.add(page);
    device.type("/hea");

    device.editor.takeBack();
    expect(typing()).toBe("");
    expect(spaceOf(id)?.shared).toBe(true);
    device.editor.takeBack();

    expect(spaceOf(id)?.shared).toBe(false);
  });

  it("waits for a connection to change who sees it, and says so", () => {
    device.editor.setSpaceShared(garden, true);
    device.drop();

    device.editor.takeBack();

    expect(spaceOf(garden)?.shared).toBe(true);
    expect(said()).toContain("offline");
  });

  it("puts back the name someone cleared before picking a colour", () => {
    goToTitle();
    device.editor.type(garden, "", 0);
    device.editor.setSpaceColour(garden, "plum");
    device.editor.stop();

    device.editor.takeBack();
    expect(device.found(garden)).toMatchObject({ title: "Garden", space: { colour: "teal" } });
    device.editor.takeBack();

    expect(device.found(garden)?.title).toBe("Garden");
  });

  it("works on a new space, which stays on the device", () => {
    const waited = device.waiting;
    const id = start();
    const { colour } = spaceOf(id) ?? {};
    device.editor.setSpaceColour(id, "moss");
    device.editor.setSpaceShared(id, true);

    device.editor.takeBack();
    expect(spaceOf(id)).toMatchObject({ colour: "moss", shared: false });
    device.editor.press("Enter", false);
    device.editor.takeBack();

    expect(spaceOf(id)).toMatchObject({ colour, shared: false });
    expect(typing()).toBe("");
    expect(canTakeBack()).toBe(false);
    expect(device.waiting).toBe(waited);
  });

  it("doesn't send a new space whose name or sharing is taken back", () => {
    const waited = device.waiting;
    const id = start();
    device.type("Allotment");
    device.editor.setSpaceShared(id, true);

    device.editor.takeBack();
    expect(device.found(id)).toMatchObject({ title: "Allotment", space: { shared: false } });
    device.editor.takeBack();
    device.editor.stop();

    expect(device.found(id)?.title).toBe("");
    expect(device.waiting).toBe(waited);
  });

  it("puts back what a space had before it was named", () => {
    const id = start();
    const { colour } = spaceOf(id) ?? {};
    device.editor.setSpaceColour(id, "moss");
    device.editor.setSpaceShared(id, true);
    device.type("Allotment");
    device.editor.stop();
    device.editor.takeBack();

    device.editor.takeBack();
    device.editor.takeBack();

    expect(device.found(id)).toMatchObject({
      title: "Allotment",
      space: { colour, shared: false },
    });
  });

  it("forgets a new space that nobody named", () => {
    const id = start();
    device.editor.setSpaceColour(id, "moss");
    device.editor.stop();
    device.places.goTo([{ id: "today", way: "place" }]);
    vi.advanceTimersByTime(pause);

    expect(device.found(id)).toBeUndefined();
    expect(canTakeBack()).toBe(false);
  });

  it("forgets a new space that nobody named once another is started", () => {
    const id = start();
    device.editor.setSpaceColour(id, "moss");
    start();

    expect(device.found(id)).toBeUndefined();
    expect(canTakeBack()).toBe(false);
  });
});

describe("taking back a date or how often something comes", () => {
  const [monthly, weekly] = ["FREQ=MONTHLY", "FREQ=WEEKLY"];
  let task: string;

  beforeEach(() => {
    task = newId();
    const place = { parentId: device.home, position: "a5", task: true };
    const value = { itemId: task, title: "Rake", ...place, when: { starts: today } };
    device.make(change({ case: "itemCreate", value }), comes(monthly));
  });

  const now = () => {
    const { when, repeat } = device.found(task) ?? {};
    return [when?.starts, repeat];
  };
  const comes = (repeat: string) =>
    change({
      case: "itemSetRepeat",
      value: { itemId: task, repeat, repeatFrom: RepeatFrom.SCHEDULE },
    });
  const goesTo = (starts: string) =>
    change({ case: "itemSetWhen", value: { itemId: task, when: { starts } } });

  it("puts back how often it came, and then its date", () => {
    device.editor.make(goesTo("2026-12-30"));
    device.editor.make(comes(weekly));

    device.editor.takeBack();
    expect(now()).toEqual(["2026-12-30", monthly]);
    device.editor.takeBack();
    expect(now()).toEqual([today, monthly]);
  });

  it("leaves both, and says so, once someone else changed the date", () => {
    device.editor.make(comes(weekly));
    device.make(goesTo("2026-12-30"));

    device.editor.takeBack();
    expect(now()).toEqual(["2026-12-30", weekly]);
    expect(messages.shown.get()?.words).toContain("changed since");
  });

  it("leaves both, and says so, once someone else changed how often it comes", () => {
    device.editor.make(goesTo("2026-12-30"));
    device.make(comes(weekly));

    device.editor.takeBack();
    expect(now()).toEqual(["2026-12-30", weekly]);
    expect(messages.shown.get()?.words).toContain("changed since");
  });

  describe("once someone else moved one of its dates on its own", () => {
    const days = () => {
      const item = device.found(task);
      const range = { from: today, to: "2027-01-06", timeZone: "Europe/Madrid" };
      const dates = item ? occurrencesBetween(item, device.view.historyOf(task), range) : [];
      return dates.map(({ when }) => when.starts);
    };
    const martaMoves = (occurrence: string, starts: string) =>
      device.make(
        change({ case: "occurrenceSet", value: { itemId: task, occurrence, when: { starts } } }),
      );

    it("leaves it as it is, and says so, when that date would be gone", () => {
      device.editor.make(comes(weekly));
      martaMoves("2026-12-29", "2026-12-30");
      const { waiting } = device;

      device.editor.takeBack();
      expect(days()).toEqual([today, "2026-12-30", "2027-01-05"]);
      expect(device.waiting).toBe(waiting);
      expect(messages.shown.get()?.words).toContain("changed since");
    });

    it("puts back how often it came when that date stays", () => {
      device.editor.make(comes(weekly));
      martaMoves(today, "2026-12-23");

      device.editor.takeBack();
      expect(now()).toEqual([today, monthly]);
      expect(days()).toEqual(["2026-12-23"]);
      expect(messages.shown.get()).toBeNull();
    });

    it("leaves all its dates where someone moved them together", () => {
      device.make(comes("FREQ=WEEKLY;BYDAY=TU"));
      const item = device.found(task);
      if (!item) throw new Error("There's no task.");
      const wednesday = { starts: "2026-12-23", ends: "", timeZone: "" };
      device.editor.make(...moveAll(item, [], today, wednesday));
      martaMoves("2026-12-30", "2026-12-31");

      device.editor.takeBack();
      expect(days()).toEqual(["2026-12-23", "2026-12-31", "2027-01-06"]);
      expect(messages.shown.get()?.words).toContain("changed since");
    });
  });
});

describe("taking back making a line a task", () => {
  let swim: string;

  beforeEach(() => {
    swim = newId();
    const place = { parentId: device.home, position: "a5" };
    const line = { lineId: swim, kind: LineKind.TEXT, text: "Swim", ...place };
    device.make(change({ case: "lineCreate", value: line }));
    device.editor.make(
      change({ case: "lineTurnIntoItem", value: { lineId: swim, title: "Swim", task: true } }),
    );
  });

  it("makes it the line it was", () => {
    device.editor.takeBack();
    expect(names()).toEqual(["Swim"]);
  });

  it("leaves the task as it is, and says so, once someone else gave it a date", () => {
    const when = { starts: "2026-12-30" };
    device.make(change({ case: "itemSetWhen", value: { itemId: swim, when } }));
    const { waiting } = device;

    device.editor.takeBack();
    expect(device.found(swim)).toMatchObject({ title: "Swim", task: true, when });
    expect(device.waiting).toBe(waiting);
    expect(messages.shown.get()?.words).toContain("changed since");
  });

  it.each<[string, () => void]>([
    ["ticked it", () => device.make(changeTick(swim, "", true, today))],
    ["wrote in it", () => writeIn(swim, "Towel")],
    ["linked to it", () => writeIn(device.home, `See [](item:${swim})`)],
  ])("leaves the task as it is, and says so, once someone else %s", (_, change) => {
    change();
    const { waiting } = device;

    device.editor.takeBack();

    expect(device.found(swim)).toMatchObject({ title: "Swim", task: true });
    expect(device.waiting).toBe(waiting);
    expect(messages.shown.get()?.words).toContain("changed since");
  });

  it("makes it the line it was from the new line inside it that nobody wrote in", () => {
    const page = new Paper(swim, swim);
    device.editor.shown(page);
    device.editor.add(page);

    device.editor.takeBack();
    device.editor.stop();

    expect(device.line(swim)?.text).toBe("Swim");
    expect(messages.shown.get()).toBeNull();
  });
});

describe("taking back something they added", () => {
  const added = () => device.view.rowsIn(device.home)[0]?.id ?? "";
  const itsWhen = () => ({ itemId: added(), when: { starts: "2026-12-30" } });
  const weekly = { repeat: "FREQ=WEEKLY", repeatFrom: RepeatFrom.SCHEDULE };
  const changes: [string, () => void][] = [
    ["gave it a date", () => device.make(change({ case: "itemSetWhen", value: itsWhen() }))],
    [
      "made it repeat",
      () => device.make(change({ case: "itemSetRepeat", value: { itemId: added(), ...weekly } })),
    ],
    ["gave it an icon", () => device.make(changeIcon(added(), "wine"))],
    ["ticked it", () => device.make(changeTick(added(), "", true, today))],
    ["wrote in it", () => writeIn(added(), "Towel")],
  ];
  const typeTask = () => {
    device.editor.add(paper);
    device.editor.turn("task");
    device.type("Swim");
    vi.advanceTimersByTime(pause);
  };

  it.each(changes)("leaves what they typed, and says so, once someone else %s", (_, change) => {
    typeTask();
    device.editor.stop();
    change();
    const { waiting } = device;

    device.editor.takeBack();

    expect(device.found(added())?.title).toBe("Swim");
    expect(device.waiting).toBe(waiting);
    expect(messages.shown.get()?.words).toContain("changed since");
  });

  it.each(changes)("leaves it with the caret still in it once someone else %s", (_, change) => {
    typeTask();
    change();

    device.editor.takeBack();

    expect(typing()).toBe("Swim");
    expect(messages.shown.get()?.words).toContain("changed since");
  });

  it.each(changes)("leaves what they added in one go once someone else %s", (_, changes) => {
    const place = { parentId: device.home, position: "a5" };
    const value = { itemId: newId(), title: "Swim", task: true, ...place };
    device.editor.make(change({ case: "itemCreate", value }));
    changes();

    device.editor.takeBack();

    expect(device.found(added())?.title).toBe("Swim");
    expect(messages.shown.get()?.words).toContain("changed since");
  });

  it("takes it away after what they did to it themselves, one thing at a time", () => {
    typeTask();
    const id = added();
    device.editor.setWhen({ starts: "2026-12-30", ends: "", timeZone: "" });
    device.editor.setIcon("wine");
    device.editor.tick(id, "", true);
    device.editor.tick(id, "", false);
    device.editor.stop();
    for (let done = 0; done < 5; done += 1) device.editor.takeBack();

    expect(names()).toEqual([]);
    expect(messages.shown.get()).toBeNull();
  });

  it("takes it away after the words they typed inside it", () => {
    typeTask();
    device.editor.goInto();
    const page = new Paper(added(), added());
    device.editor.shown(page);
    device.type("Towel");
    vi.advanceTimersByTime(pause);

    device.editor.takeBack();
    device.editor.takeBack();
    device.editor.stop();

    expect(names()).toEqual([]);
    expect(messages.shown.get()).toBeNull();
  });
});

describe("taking back a tick", () => {
  let rake: string;
  const isTicked = () => [...device.view.rows.tick.values()].some(({ itemId }) => itemId === rake);
  const byOthers = (ticked: boolean) => device.make(changeTick(rake, "", ticked, today));

  beforeEach(() => {
    rake = newId();
    const place = { parentId: device.home, position: "a5" };
    const value = { itemId: rake, title: "Rake", task: true, ...place };
    device.make(change({ case: "itemCreate", value }));
  });

  it("changes nothing, and says so, once someone else took it away", () => {
    device.editor.tick(rake, "", true);
    byOthers(false);
    const { waiting } = device;

    device.editor.takeBack();

    expect(isTicked()).toBe(false);
    expect(device.waiting).toBe(waiting);
    expect(messages.shown.get()?.words).toContain("changed since");
  });

  it("leaves the tick of someone else who ticked it again", () => {
    device.editor.tick(rake, "", true);
    byOthers(false);
    byOthers(true);

    device.editor.takeBack();

    expect(isTicked()).toBe(true);
    expect(messages.shown.get()?.words).toContain("changed since");
  });

  it("goes back through ticking it and taking the tick away", () => {
    device.editor.tick(rake, "", true);
    device.editor.tick(rake, "", false);

    device.editor.takeBack();
    expect(isTicked()).toBe(true);
    device.editor.takeBack();

    expect(isTicked()).toBe(false);
    expect(messages.shown.get()).toBeNull();
  });
});

describe("taking back turning a task without a name into something else", () => {
  it.each([LineKind.HEADING, LineKind.BULLET, LineKind.TEXT] as const)(
    "puts the caret back in the task, and leaves no other line, after kind %i",
    (kind) => {
      write("Rake", "Oil", "Sweep");
      const [, oil] = device.view.rowsIn(device.home);
      const id = oil?.id ?? "";
      device.tap(paper, id);
      device.editor.type(id, "", 0);
      device.editor.makeTask(true);
      vi.advanceTimersByTime(pause);
      device.editor.turn(kind);
      expect(device.found(id)).toBeUndefined();

      device.editor.takeBack();

      expect(names()).toEqual(["Rake", "task ", "Sweep"]);
      expect(device.editor.on.get()).toMatchObject({ id, text: "", typing: true });
      device.type("Mow");
      device.editor.stop();
      expect(names()).toEqual(["Rake", "task Mow", "Sweep"]);
    },
  );
});

describe("taking back archiving a space, and bringing one back", () => {
  let garden: string;
  let stop: () => void;

  beforeEach(() => {
    stop = followPages(device.household, device.places, device.opened);
    garden = newId();
    const value = { spaceId: garden, name: "Garden", colour: "teal" };
    device.make(change({ case: "spaceCreate", value }));
  });
  afterEach(() => stop());

  const said = () => messages.shown.get()?.words;
  const offered = () => messages.shown.get()?.offers.map(({ title }) => title);
  const openPage = () => device.places.place.get().trail[0].id;
  const isArchived = () => device.found(garden)?.space?.archived;
  const archive = () => archiveSpace(device.editor, device.household, device.places, garden);
  const setElsewhere = (archived: boolean) =>
    device.make(change({ case: "spaceSetArchived", value: { spaceId: garden, archived } }));

  function openGarden(): Paper {
    const page = new Paper(garden, garden);
    device.places.goTo([{ id: garden, way: "place" }]);
    device.editor.shown(page);
    return page;
  }

  it("brings the space back, and then takes back what was written before it", () => {
    write("Rake the leaves");
    device.editor.stop();
    archive();

    device.editor.takeBack();
    expect(isArchived()).toBe(false);
    expect(names()).toEqual(["Rake the leaves"]);
    expect(said()).toBeUndefined();
    device.editor.takeBack();

    expect(names()).toEqual([]);
    expect(canTakeBack()).toBe(false);
  });

  it("takes back what was written in the space once the space is back", () => {
    device.editor.add(openGarden());
    device.type("Prune the roses");
    archive();
    device.editor.takeBack();
    expect(device.view.rowsIn(garden)).toHaveLength(1);

    device.editor.takeBack();

    expect(device.view.rowsIn(garden)).toHaveLength(0);
  });

  it("leaves nothing to take back once the message's Undo did it", () => {
    openGarden();
    archive();
    messages.take();

    expect(isArchived()).toBe(false);
    expect(openPage()).toBe(garden);
    expect(canTakeBack()).toBe(false);
  });

  it("leaves a space someone else brought back since, and says so", () => {
    archive();
    setElsewhere(false);

    device.editor.takeBack();

    expect(isArchived()).toBe(false);
    expect(said()).toContain("changed since");
  });

  it("archives a space again that was brought back, says so and offers to bring it back", () => {
    setElsewhere(true);
    bringBack(device.editor, garden);

    device.editor.takeBack();
    expect(isArchived()).toBe(true);
    expect(said()).toBe("“Garden” is archived, with everything in it");
    expect(offered()).toEqual(["Bring back"]);
    messages.take();

    expect(isArchived()).toBe(false);
    expect(canTakeBack()).toBe(true);
  });

  it("says nothing of a space it archived again once it takes back archiving it too", () => {
    archive();
    bringBack(device.editor, garden);
    device.editor.takeBack();
    expect(said()).toContain("is archived");

    device.editor.takeBack();

    expect(isArchived()).toBe(false);
    expect(said()).toBeUndefined();
  });

  it("closes a message that says nothing can change there while it's archived", () => {
    archive();
    device.household.sayWhyNot(garden);
    expect(said()).toBe("“Garden” is archived");

    device.editor.takeBack();

    expect(isArchived()).toBe(false);
    expect(said()).toBeUndefined();
  });

  it("closes a message that says it was archived elsewhere", () => {
    archive();
    setElsewhere(false);
    openGarden();
    setElsewhere(true);
    expect(said()).toBe("“Garden” was archived");

    device.editor.takeBack();

    expect(isArchived()).toBe(false);
    expect(said()).toBeUndefined();
  });

  it("leaves a message about something else when the space comes back", () => {
    archive();
    messages.say("The link is copied");

    device.editor.takeBack();

    expect(isArchived()).toBe(false);
    expect(said()).toBe("The link is copied");
  });

  it("has nothing to take back for a space that was already back", () => {
    bringBack(device.editor, garden);

    expect(canTakeBack()).toBe(false);
  });

  it("counts bringing a space back from the message that says it's archived", () => {
    setElsewhere(true);
    device.editor.add(openGarden());
    expect(offered()).toEqual(["Bring back"]);
    messages.take();
    expect(isArchived()).toBe(false);

    device.editor.takeBack();

    expect(isArchived()).toBe(true);
  });

  it("goes to Today from a new line in the space it archives again, and leaves no line there", () => {
    setElsewhere(true);
    bringBack(device.editor, garden);
    device.editor.add(openGarden());
    expect(typing()).toBe("");

    device.editor.takeBack();

    expect(isArchived()).toBe(true);
    expect(openPage()).toBe("today");
    expect(device.editor.on.get()).toBeNull();
    expect(device.view.rowsIn(garden)).toHaveLength(0);
    expect(said()).toBe("“Garden” is archived, with everything in it");
  });

  it("leaves no empty line in the space it archives again after taking back its words", () => {
    setElsewhere(true);
    bringBack(device.editor, garden);
    device.editor.add(openGarden());
    device.type("Seeds");
    vi.advanceTimersByTime(pause);
    device.editor.takeBack();
    expect(typing()).toBe("");
    expect(isArchived()).toBe(false);

    device.editor.takeBack();

    expect(isArchived()).toBe(true);
    expect(device.view.rowsIn(garden)).toHaveLength(0);
  });

  it("goes on typing in another space while it takes back archiving this one", () => {
    archive();
    device.places.goTo([{ id: device.home, way: "place" }]);
    device.editor.add(paper);

    device.editor.takeBack();

    expect(isArchived()).toBe(false);
    expect(typing()).toBe("");
  });

  it("works without a connection", () => {
    device.drop();
    archive();
    device.editor.takeBack();

    expect(isArchived()).toBe(false);
  });
});

describe("taking back a new name after ticking a task", () => {
  const doc = newId();
  const task = newId();
  const isTicked = () => [...device.view.rows.tick.values()].some(({ itemId }) => itemId === task);
  const wordsIn = (id: string) =>
    device.view.rowsIn(id).map((row) => (row.is === "item" ? row.item.title : row.line.text));

  beforeEach(() => {
    const place = { parentId: device.home, position: "a0" };
    const value = { itemId: task, title: "Rake", task: true, ...place };
    device.make(change({ case: "itemCreate", value }));
    device.editor.tick(task, "", true);
  });

  const makePage = () => {
    const place = { parentId: device.home, position: "a1" };
    device.make(change({ case: "itemCreate", value: { itemId: doc, title: "Garden", ...place } }));
  };
  const makeLine = (text: string) => {
    const place = { parentId: device.home, position: "a1", kind: LineKind.TEXT };
    device.make(change({ case: "lineCreate", value: { lineId: doc, text, ...place } }));
  };
  const openPage = () => {
    device.editor.open({ paper, id: doc, parentId: device.home, isTitle: false });
    const page = new Paper(doc, doc);
    device.editor.shown(page);
    return page;
  };
  const closePage = (page: Paper) => {
    device.places.goTo([{ id: device.home, way: "place" }]);
    device.editor.left(page);
    vi.advanceTimersByTime(pause);
  };
  const goToTitle = (page: Paper) => {
    const { length } = device.found(doc)?.title ?? "";
    device.editor.goTo({ paper: page, id: doc, parentId: device.home, isTitle: true }, length);
  };

  it("puts back the name of a page opened from a line, and keeps the tick", () => {
    makeLine("Garden");
    goToTitle(openPage());
    device.type(" plan");
    device.editor.stop();
    expect(device.found(doc)?.title).toBe("Garden plan");

    device.editor.takeBack();

    expect(device.found(doc)?.title).toBe("Garden");
    expect(messages.shown.get()).toBeNull();
    expect(isTicked()).toBe(true);
  });

  it("keeps the new name of a page opened from a line, and the rest of the line inside", () => {
    makeLine("Garden. Then the shed");
    goToTitle(openPage());
    device.type(" Plan");
    device.editor.press("Enter", false);
    device.type("Dig");
    device.editor.stop();

    expect(device.found(doc)?.title).toBe("Garden. Plan");
    expect(wordsIn(doc)).toEqual(["Dig", "Then the shed"]);
  });

  it("keeps the rest of a line whose name changes in its row while its page is open", () => {
    makeLine("Garden. Then the shed");
    openPage();
    device.tap(paper, doc);
    device.type(" Plan");
    device.editor.stop();

    expect(device.found(doc)?.title).toBe("Garden. Plan");
    expect(wordsIn(doc)).toEqual(["Then the shed"]);
  });

  it("makes a page opened from a line text again, with its new name, when it's left empty", () => {
    makeLine("Garden");
    const page = openPage();
    goToTitle(page);
    device.type(" plan");
    closePage(page);
    expect(names()).toEqual(["task Rake", "Garden plan"]);

    device.editor.takeBack();

    expect(names()).toEqual(["task Rake", "Garden"]);
    expect(isTicked()).toBe(true);
  });

  describe("when the page was opened from a line and left empty", () => {
    const rename = (words: string, page = openPage()) => {
      goToTitle(page);
      device.type(words);
      vi.advanceTimersByTime(pause);
      return page;
    };
    const makeBullet = () => {
      const place = { parentId: device.home, position: "a1", kind: LineKind.BULLET };
      device.make(change({ case: "lineCreate", value: { lineId: doc, text: "Garden", ...place } }));
    };
    const title = () => device.found(doc)?.title;
    const isOpen = () => device.places.isShown(doc);
    let stop: () => void;

    beforeEach(() => {
      stop = followPages(device.household, device.places, device.opened);
      makeBullet();
    });
    afterEach(() => stop());

    it("leaves the line it was, once the page is closed", () => {
      closePage(rename(" plan"));

      device.editor.takeBack();

      expect(device.line(doc)).toMatchObject({ text: "Garden", kind: LineKind.BULLET });
      expect(messages.shown.get()).toBeNull();
      expect(isTicked()).toBe(true);
    });

    it("puts the name back from the title of the page, once it's open again", () => {
      closePage(rename(" plan"));
      goToTitle(openPage());

      device.editor.takeBack();

      expect(typing()).toBe("Garden");
      expect(isOpen()).toBe(true);
      expect(messages.shown.get()).toBeNull();
      device.type("er");
      vi.advanceTimersByTime(pause);
      expect(title()).toBe("Gardener");
    });

    it("puts the name back from the page's first line, once it's open again", () => {
      closePage(rename(" plan"));
      const page = openPage();

      device.editor.takeBack();

      expect(title()).toBe("Garden");
      expect(typing()).toBe("");
      expect(messages.shown.get()).toBeNull();
      device.type("Dig");
      closePage(page);
      expect(wordsIn(doc)).toEqual(["Dig"]);
      expect(title()).toBe("Garden");
    });

    it.each([true, false])("leaves the line it was, with the page still open: %s", (stays) => {
      let page = rename(" plan");
      if (!stays) {
        closePage(page);
        page = openPage();
      }

      device.editor.takeBack();
      expect(isOpen()).toBe(true);
      closePage(page);

      expect(device.line(doc)).toMatchObject({ text: "Garden", kind: LineKind.BULLET });
    });

    it("goes back one name at a time, and never leaves an empty page", () => {
      closePage(rename("er", rename(" plan")));
      expect(device.line(doc)?.text).toBe("Garden planer");

      device.editor.takeBack();
      expect(device.line(doc)?.text).toBe("Garden plan");
      device.editor.takeBack();

      expect(device.line(doc)).toMatchObject({ text: "Garden", kind: LineKind.BULLET });
      expect(messages.shown.get()).toBeNull();
    });

    it("puts the name back and keeps what someone else wrote on the page since", () => {
      closePage(rename(" plan"));
      writeIn(doc, "Dig");
      expect(title()).toBe("Garden plan");

      device.editor.takeBack();

      expect(title()).toBe("Garden");
      expect(wordsIn(doc)).toEqual(["Dig"]);
      expect(messages.shown.get()).toBeNull();
    });

    it("leaves it, and says so, once someone else made the line a task", () => {
      closePage(rename(" plan"));
      const value = { lineId: doc, title: "Garden plan", task: true };
      device.make(change({ case: "lineTurnIntoItem", value }));

      device.editor.takeBack();

      expect(device.found(doc)).toMatchObject({ title: "Garden plan", task: true });
      expect(messages.shown.get()?.words).toContain("changed since");
    });
  });

  it("makes an empty page named in its row text again only once the page is closed", () => {
    makePage();
    const page = openPage();
    device.tap(paper, doc);
    device.type("s");
    device.editor.stop();
    expect(names()).toEqual(["task Rake", "task Gardens"]);

    closePage(page);

    expect(names()).toEqual(["task Rake", "Gardens"]);
  });

  it("goes on in the row of an empty page that closes, which is text again once it's left", () => {
    makePage();
    const page = openPage();
    goToTitle(page);
    device.type("s");
    vi.advanceTimersByTime(pause);
    device.tap(paper, doc);
    closePage(page);
    device.type(" plan");
    expect(typing()).toBe("Gardens plan");
    expect(device.found(doc)).toBeDefined();

    device.editor.stop();

    expect(names()).toEqual(["task Rake", "Gardens plan"]);
  });

  it("puts back a name that ends in a space, from another place that shows it", () => {
    makePage();
    const page = openPage();
    device.tap(paper, doc);
    device.type("s ");
    goToTitle(page);
    device.editor.takeBack();

    expect(typing()).toBe("Garden");
    expect(messages.shown.get()).toBeNull();
    expect(isTicked()).toBe(true);
  });

  it("puts back the name given in a row while its page is open beside it, and written in", () => {
    makePage();
    const page = openPage();
    device.tap(paper, doc);
    device.type("s");
    device.editor.add(page);
    expect(device.found(doc)?.title).toBe("Gardens");

    device.editor.takeBack();

    expect(device.found(doc)?.title).toBe("Garden");
    expect(messages.shown.get()).toBeNull();
    expect(isTicked()).toBe(true);
  });
});

describe("deleting an item from its own page", () => {
  const shed = newId();
  const roof = newId();
  let stop: () => void;

  beforeEach(() => {
    stop = followPages(device.household, device.places, device.opened);
    const inHome = { parentId: device.home, position: "a5" };
    const inShed = { parentId: shed, position: "a5" };
    device.make(change({ case: "itemCreate", value: { itemId: shed, title: "Shed", ...inHome } }));
    device.make(change({ case: "itemCreate", value: { itemId: roof, title: "Roof", ...inShed } }));
    device.places.open(shed, "row");
    device.places.open(roof, "row");
  });
  afterEach(() => stop());

  const openPages = () => device.places.place.get().trail.map(({ id }) => id);
  const deleteIt = (id: string) => deletePage(device.editor, device.household, device.places, id);

  it("goes back to the page above, and Undo in the message opens it again", () => {
    deleteIt(roof);
    expect(openPages()).toEqual([device.home, shed]);
    expect(device.found(roof)).toBeUndefined();
    expect(messages.shown.get()?.words).toBe("“Roof” is deleted");

    messages.take();

    expect(openPages()).toEqual([device.home, shed, roof]);
    expect(device.found(roof)?.title).toBe("Roof");
    expect(canTakeBack()).toBe(false);
  });

  it("closes what was open inside it too, and Undo opens both again", () => {
    deleteIt(shed);
    expect(openPages()).toEqual([device.home]);

    messages.take();

    expect(openPages()).toEqual([device.home, shed, roof]);
  });

  it("goes back from another place to where the item was, once Undo brings it back", () => {
    deleteIt(roof);
    device.places.goTo([{ id: "today", way: "place" }]);

    messages.take();

    expect(openPages()).toEqual([device.home, shed, roof]);
  });
});

describe("the message about something that's taken back", () => {
  const [thursday, friday] = ["2026-12-24", "2026-12-25"];
  const daily = new Paper(today, today, { day: today });
  const on = (starts: string) => ({ starts, ends: "", timeZone: "" });
  const said = () => messages.shown.get()?.words;
  const whenOf = (id: string) => device.found(id)?.when?.starts;

  function add(title: string, repeat = "") {
    const itemId = newId();
    const place = { parentId: device.home, position: `a${device.view.rowsIn(device.home).length}` };
    const value = { itemId, ...place, title, task: true, when: on(today), repeat };
    device.make(change({ case: "itemCreate", value }));
    return itemId;
  }

  function moveTo(id: string, day: string) {
    const date = { id, occurrence: device.found(id)?.repeat ? today : "", when: on(today) };
    const isInSight = () => false;
    moveOnCalendar(device.household, device.editor, date, on(day), { isInSight });
  }

  it("goes away with a move to a day that's out of sight", () => {
    const rake = add("Rake");
    moveTo(rake, thursday);
    expect(said()).toBe("“Rake” is on Thu 24 Dec");

    device.editor.takeBack();

    expect(whenOf(rake)).toBe(today);
    expect(said()).toBeUndefined();
  });

  it("goes away with a row that's deleted", () => {
    const rake = add("Rake");
    device.editor.moves.delete([rake]);
    expect(said()).toBe("“Rake” is deleted");

    device.editor.takeBack();

    expect(names()).toEqual(["task Rake"]);
    expect(said()).toBeUndefined();
  });

  it("goes away with a row that's sent to another space", () => {
    const rake = add("Rake");
    device.editor.moves.send([rake], device.inbox);
    expect(said()).toContain("is in Inbox");

    device.editor.takeBack();

    expect(names()).toEqual(["task Rake"]);
    expect(said()).toBeUndefined();
  });

  it("goes away with what's added to the Inbox", () => {
    addToInbox(device.editor, device.household, "Passport photos");
    expect(said()).toBe("“Passport photos” is in your Inbox");

    device.editor.takeBack();

    expect(device.view.rowsIn(device.inbox)).toEqual([]);
    expect(said()).toBeUndefined();
  });

  it("goes away with one date of several that moved on the calendar", () => {
    moveTo(add("Water", "FREQ=WEEKLY;BYDAY=TU"), thursday);
    expect(said()).toBe("“Water” is on Thu 24 Dec, just this once");

    device.editor.takeBack();

    expect(said()).toBeUndefined();
  });

  it("goes away with all the dates that moved on the calendar", () => {
    const water = add("Water", "FREQ=WEEKLY;BYDAY=TU");
    moveTo(water, thursday);
    messages.take();
    expect(whenOf(water)).toBe(thursday);
    expect(said()).toContain("“Water”");

    device.editor.takeBack();

    expect(whenOf(water)).toBe(today);
    expect(said()).toBeUndefined();
  });

  it("goes away with a date that changed just this once", () => {
    const water = add("Water", "FREQ=WEEKLY;BYDAY=TU");
    device.tap(paper, water);
    device.editor.setWhen(on(thursday));
    expect(said()).toBe("“Water” is on Thu 24 Dec, just this once");

    device.editor.takeBack();

    expect(said()).toBeUndefined();
  });

  it("goes away with the last date given on a day's page, and not with a name typed since", () => {
    const rake = add("Rake");
    device.tap(daily, rake);
    device.editor.setWhen(on(thursday));
    device.editor.setWhen(on(friday));
    device.editor.type(rake, "Rake it", 7);
    device.editor.stop();
    expect(said()).toBe("“Rake it” is on Fri 25 Dec");

    device.editor.takeBack();
    expect(device.found(rake)?.title).toBe("Rake");
    expect(said()).toBe("“Rake it” is on Fri 25 Dec");
    device.editor.takeBack();

    expect(whenOf(rake)).toBe(thursday);
    expect(said()).toBeUndefined();
  });

  describe("with an Undo for the dates given on a day's page", () => {
    const leaveWith = (...days: string[]) => {
      const rake = add("Rake");
      device.tap(daily, rake);
      device.editor.type(rake, "Rake it", 7);
      vi.advanceTimersByTime(pause);
      for (const day of days) device.editor.setWhen(on(day));
      return rake;
    };

    it.each([[[thursday]], [[thursday, friday]]])(
      "takes back all of them, and then what came before: %j",
      (days) => {
        const rake = leaveWith(...days);
        device.editor.stop();
        messages.take();
        expect(whenOf(rake)).toBe(today);

        device.editor.takeBack();

        expect(whenOf(rake)).toBe(today);
        expect(device.found(rake)?.title).toBe("Rake");
        expect(canTakeBack()).toBe(false);
      },
    );

    it("takes back how often it comes too, and not a name typed in between", () => {
      const rake = leaveWith(thursday);
      device.editor.type(rake, "Rake it all", 11);
      device.editor.setRepeat({
        rule: { frequency: "weekly", interval: 1, days: [] },
        fromTick: false,
      });
      device.editor.stop();

      messages.take();

      expect(device.found(rake)).toMatchObject({ title: "Rake it all", repeat: "" });
      expect(whenOf(rake)).toBe(today);
    });

    it("takes back all its dates that moved with one of them", () => {
      const rake = leaveWith(thursday);
      device.editor.setRepeat({
        rule: { frequency: "weekly", interval: 1, days: [] },
        fromTick: false,
      });
      device.editor.setWhen(on(friday));
      expect(said()).toContain("just this once");
      messages.take();
      expect(whenOf(rake)).toBe(friday);
      device.editor.stop();

      messages.take();

      expect(device.found(rake)).toMatchObject({ title: "Rake it", repeat: "" });
      expect(whenOf(rake)).toBe(today);
      expect(said()).toBeUndefined();
    });

    it("takes back only the ones that Ctrl Z hasn't", () => {
      const rake = leaveWith(thursday, friday);
      device.editor.takeBack();
      device.editor.stop();
      expect(said()).toBe("“Rake it” is on Thu 24 Dec");

      messages.take();

      expect(whenOf(rake)).toBe(today);
      device.editor.takeBack();
      expect(device.found(rake)?.title).toBe("Rake");
    });

    it("goes away once Ctrl Z took back the one it's about", () => {
      const rake = leaveWith(thursday, friday);
      device.editor.takeBack();
      device.editor.stop();

      device.editor.takeBack();

      expect(whenOf(rake)).toBe(today);
      expect(said()).toBeUndefined();
    });

    it("leaves the date someone else gave it since, and says so", () => {
      const rake = leaveWith(thursday);
      device.editor.stop();
      const { shown } = messages;
      const offer = shown.get()?.offers[0];
      device.make(change({ case: "itemSetWhen", value: { itemId: rake, when: on(friday) } }));
      expect(offer).toBeDefined();

      messages.take();

      expect(whenOf(rake)).toBe(friday);
      expect(said()).toContain("changed since");
    });
  });

  it("goes away with a task of a day that became a line of the Inbox", () => {
    device.editor.add(daily);
    device.type("Nuts");
    vi.advanceTimersByTime(pause);
    device.editor.setWhen(null);
    device.editor.makeTask(false);
    expect(said()).toBe("“Nuts” is in your Inbox");

    device.editor.takeBack();

    expect(device.view.rowsIn(device.inbox)).toMatchObject([{ item: { title: "Nuts" } }]);
    expect(said()).toBeUndefined();
  });

  it("goes away with a task of a day that became a line of the Inbox to link something", () => {
    add("Nuts and bolts");
    device.editor.add(daily);
    device.type("Nuts");
    vi.advanceTimersByTime(pause);
    device.editor.setWhen(null);
    device.editor.turnInto("link");
    expect(said()).toBe("“Nuts” is in your Inbox");

    device.editor.takeBack();

    expect(device.view.rowsIn(device.inbox)).toMatchObject([{ item: { title: "Nuts" } }]);
    expect(said()).toBeUndefined();
  });

  it("stays while something else is taken back", () => {
    const rake = add("Rake");
    device.editor.moves.delete([rake]);
    write("Oil");
    expect(said()).toBe("“Rake” is deleted");

    device.editor.takeBack();
    expect(said()).toBe("“Rake” is deleted");
    messages.take();

    expect(names()).toContain("task Rake");
  });

  it("stays when it's about something later than what's taken back", () => {
    const rake = add("Rake");
    device.editor.moves.delete([rake]);
    messages.say("The link is copied");

    device.editor.takeBack();

    expect(names()).toEqual(["task Rake"]);
    expect(said()).toBe("The link is copied");
  });
});

describe("taking back something done in several parts", () => {
  const [milk, eggs] = [newId(), newId()];
  const said = () => messages.shown.get()?.words;
  const send = (id: string, text: string, position: string) => {
    const place = { spaceId: device.home, parentId: device.home, position };
    device.send({ case: "line", value: { id, ...place, kind: LineKind.TEXT, text } });
  };
  const changeBySomeoneElse = (lineId: string, text: string) =>
    device.make(change({ case: "lineSetText", value: { lineId, text } }));
  const part = () => {
    device.editor.goTo({ paper, id: milk, parentId: device.home, isTitle: false }, 4, 5);
    device.editor.press("Enter", false);
    vi.advanceTimersByTime(pause);
  };
  const isWriting = (memberId: string, lineId: string) =>
    device.receive({ case: "holds", value: { lines: [{ lineId, memberId, freeIn: 60_000 }] } });

  beforeEach(() => send(milk, "Milk Bread", "a1"));

  it("puts a parted line back together", () => {
    part();
    expect(names()).toEqual(["Milk", "Bread"]);

    device.editor.takeBack();

    expect(names()).toEqual(["Milk Bread"]);
    expect(said()).toBeUndefined();
  });

  it("changes nothing, and says so, once someone else changed one of the parts", () => {
    part();
    changeBySomeoneElse(milk, "Oat milk");

    device.editor.takeBack();

    expect(names()).toEqual(["Oat milk", "Bread"]);
    expect(said()).toContain("changed since");
    expect(typing()).toBe("Bread");
  });

  it("changes nothing, and says who, while someone else writes in one of the parts", () => {
    part();
    isWriting(device.marta, milk);

    device.editor.takeBack();

    expect(names()).toEqual(["Milk", "Bread"]);
    expect(said()).toBe("Marta is writing here");
  });

  it("changes nothing, and says so, once one of the parts can't change without a connection", () => {
    part();
    device.drop();

    device.editor.takeBack();

    expect(names()).toEqual(["Milk", "Bread"]);
    expect(said()).toContain("offline");
  });

  it("goes on to what came before it once it couldn't", () => {
    send(eggs, "Eggs", "a2");
    device.tap(paper, eggs);
    device.type(" and flour");
    vi.advanceTimersByTime(pause);
    part();
    changeBySomeoneElse(milk, "Oat milk");
    device.editor.takeBack();

    device.editor.takeBack();

    expect(names()).toEqual(["Oat milk", "Bread", "Eggs"]);
    expect(canTakeBack()).toBe(false);
  });

  it.each([true, false])("takes away all the lines they pasted, while typing: %s", (types) => {
    device.editor.add(paper);
    const { id = "" } = device.editor.on.get() ?? {};
    device.editor.type(id, "Eggs\nFlour\nSalt", 16);
    vi.advanceTimersByTime(pause);
    expect(names()).toEqual(["Milk Bread", "Eggs", "Flour", "Salt"]);
    if (!types) device.editor.stop();

    device.editor.takeBack();
    device.editor.stop();

    expect(names()).toEqual(["Milk Bread"]);
    expect(said()).toBeUndefined();
  });

  it("leaves all the lines they pasted once someone else changed one", () => {
    device.editor.add(paper);
    const { id = "" } = device.editor.on.get() ?? {};
    device.editor.type(id, "Eggs\nFlour\nSalt", 16);
    vi.advanceTimersByTime(pause);
    device.editor.stop();
    const flour = device.view.rowsIn(device.home)[2]?.id ?? "";
    changeBySomeoneElse(flour, "Rye flour");

    device.editor.takeBack();

    expect(names()).toEqual(["Milk Bread", "Eggs", "Rye flour", "Salt"]);
    expect(said()).toContain("changed since");
  });

  it("brings back a line made and erased without a connection", () => {
    device.drop();
    write("Rake");
    const { id = "" } = device.editor.on.get() ?? {};
    device.editor.type(id, "", 0);
    device.editor.stop();
    expect(names()).toEqual(["Milk Bread"]);

    device.editor.takeBack();

    expect(names()).toEqual(["Milk Bread", "Rake"]);
    expect(said()).toBeUndefined();
  });
});

describe("taking back a row they made", () => {
  const start = (words = "Swim") => {
    device.editor.add(paper);
    device.editor.makeTask(true);
    device.type(words);
    vi.advanceTimersByTime(pause);
    device.editor.stop();
  };

  it("leaves nothing more to take back of it once it's gone", () => {
    start();
    expect(names()).toEqual(["task Swim"]);

    device.editor.takeBack();

    expect(names()).toEqual([]);
    expect(canTakeBack()).toBe(false);
  });

  it("goes on to what they did before it", () => {
    write("Rake");
    device.editor.stop();
    start();
    device.editor.takeBack();
    expect(names()).toEqual(["Rake"]);

    device.editor.takeBack();

    expect(names()).toEqual([]);
    expect(messages.shown.get()).toBeNull();
    expect(canTakeBack()).toBe(false);
  });
});

describe("taking back what came before a row whose words were erased at once", () => {
  const list = new Paper("today", "today", { day: today });
  const pages: [string, () => Paper, () => string][] = [
    ["a page", () => paper, () => device.home],
    ["a list of a day", () => list, () => device.inbox],
  ];
  const wordsIn = (id: string) =>
    device.view.rowsIn(id).map((row) => (row.is === "item" ? row.item.title : row.line.text));
  const eraseAtOnce = () => {
    device.type("Oil");
    device.editor.type(device.editor.on.get()?.id ?? "", "", 0);
  };
  const writeThenErase = (page: Paper) => {
    device.editor.shown(page);
    device.editor.add(page);
    device.type("Rake");
    vi.advanceTimersByTime(pause);
    device.editor.press("Enter", false);
    eraseAtOnce();
  };

  describe.each(pages)("on %s", (_, page, holder) => {
    it.each<[string, () => void]>([
      ["left", () => device.editor.stop()],
      ["taken away with Backspace", () => device.editor.press("Backspace", false)],
    ])("is done at once when the row was %s", (_, leave) => {
      writeThenErase(page());
      leave();
      device.editor.stop();
      expect(wordsIn(holder())).toEqual(["Rake"]);

      device.editor.takeBack();

      expect(wordsIn(holder())).toEqual([]);
      expect(canTakeBack()).toBe(false);
    });

    it("is done at once while they're still in the row", () => {
      writeThenErase(page());

      device.editor.takeBack();

      expect(wordsIn(holder())).not.toContain("Rake");
    });
  });

  it("isn't offered when nothing did", () => {
    device.editor.add(paper);
    eraseAtOnce();

    expect(canTakeBack()).toBe(false);
  });

  it("takes the row away first when they typed in it again later", () => {
    writeThenErase(paper);
    vi.advanceTimersByTime(pause);
    device.type("Sweep");
    device.editor.stop();
    expect(names()).toEqual(["Rake", "Sweep"]);

    device.editor.takeBack();
    expect(names()).toEqual(["Rake"]);
    device.editor.takeBack();
    expect(names()).toEqual([]);
  });

  it("takes the words typed since away first, and then a date given in between", () => {
    device.editor.add(paper);
    device.editor.makeTask(true);
    eraseAtOnce();
    device.editor.setWhen({ starts: today, ends: "", timeZone: "" });
    vi.advanceTimersByTime(pause);
    device.type("Sweep");
    device.editor.stop();
    const [row] = device.view.rowsIn(device.home);

    device.editor.takeBack();
    expect(device.found(row?.id ?? "")).toMatchObject({ title: "", when: { starts: today } });
    device.editor.takeBack();

    expect(device.found(row?.id ?? "")?.when).toBeUndefined();
    expect(messages.shown.get()).toBeNull();
  });
});

describe("the last thing done to a row", () => {
  it("can be taken back on its own, whatever was done to others since", () => {
    write("Rake", "Oil");
    device.editor.stop();
    const [rake] = device.view.rowsIn(device.home);
    const id = rake?.id ?? "";
    device.editor.moves.delete([id]);
    device.editor.moves.send([device.view.rowsIn(device.home)[0]?.id ?? ""], device.inbox);
    expect(names()).toEqual([]);

    device.editor.takeBack(device.editor.lastDoneTo(id) ?? undefined);

    expect(names()).toEqual(["Rake"]);
  });

  it("is nothing for a row that only others changed", () => {
    const itemId = newId();
    const place = { parentId: device.home, position: "a5" };
    device.make(change({ case: "itemCreate", value: { itemId, title: "Rake", ...place } }));

    expect(device.editor.lastDoneTo(itemId)).toBeNull();
  });
});
