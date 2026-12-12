import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Box } from "../src/page/beside-list";

const reduceMotion = { on: false, heard: new Set<(on: boolean) => void>() };

vi.mock("react-native", async () => {
  const web = await import("react-native-web");
  return {
    ...web,
    AccessibilityInfo: {
      isReduceMotionEnabled: async () => reduceMotion.on,
      addEventListener: (_: string, hear: (on: boolean) => void) => {
        reduceMotion.heard.add(hear);
        return { remove: () => reduceMotion.heard.delete(hear) };
      },
    },
  };
});
const { Landings } = await import("../src/capture/landing-flights");

function setReduceMotion(on: boolean) {
  reduceMotion.on = on;
  for (const hear of reduceMotion.heard) hear(on);
}
const { paces } = await import("../src/design/tokens");

const frame: Box = { left: 0, top: 0, width: 400, height: 800 };
const sheet: Box = { left: 0, top: 600, width: 400, height: 200 };
const words: Box = { left: 60, top: 630, width: 200, height: 24 };
const row: Box = { left: 16, top: 120, width: 368, height: 38 };
const underSheet: Box = { left: 16, top: 620, width: 368, height: 38 };

let landings: InstanceType<typeof Landings>;
let counted: number[];
let tapped: number;

function send(itemId: string, quickly = false) {
  landings.send({
    itemId,
    title: "Picture hooks",
    quickly,
    chip: {
      measure: (then) => then({ left: 16, top: 700, width: 100, height: 32 }),
      count: (by) => counted.push(by),
    },
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  tapped = 0;
  vi.stubGlobal("window", { navigator: { vibrate: () => ++tapped > 0 } });
  landings = new Landings();
  landings.framed(frame);
  counted = [];
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setReduceMotion(false);
});

describe("a task sent from the capture's line", () => {
  it("waits away from its list, flies as a sticker to its row in sight, then lands there", () => {
    send("hooks");
    landings.waiting("hooks", row);
    landings.measured("hooks", words, sheet);

    expect(landings.landingOf("hooks")).toBe("away");
    expect(landings.stickers().map(({ itemId }) => itemId)).toEqual(["hooks"]);
    expect(landings.lifted("hooks")).toEqual(row);

    expect(tapped).toBe(0);
    landings.arrived("hooks");
    expect(landings.landingOf("hooks")).toBe("landing");
    expect(tapped).toBe(1);
    landings.stickerDone("hooks");
    landings.settled("hooks");

    expect(landings.landingOf("hooks")).toBeNull();
    expect(landings.stickers()).toEqual([]);
    expect(counted).toEqual([]);
  });

  it("goes into the chip, which counts it, when its row is under the capture's sheet", () => {
    send("hooks");
    landings.waiting("hooks", underSheet);
    landings.measured("hooks", words, sheet);

    expect(landings.lifted("hooks")).toBeNull();
    expect(counted).toEqual([]);
    landings.inChip("hooks");

    expect(counted).toEqual([1]);
    expect(tapped).toBe(1);
    expect(landings.landingOf("hooks")).toBeNull();
  });

  it("goes into the chip when no list in sight shows it", () => {
    send("hooks");
    landings.measured("hooks", words, sheet);

    expect(landings.lifted("hooks")).toBeNull();
    landings.inChip("hooks");

    expect(counted).toEqual([1]);
  });

  it("tells its listeners as the task moves on, until they stop listening", () => {
    const heard = vi.fn();
    const stop = landings.subscribe(heard);
    send("hooks");
    const once = heard.mock.calls.length;
    stop();
    landings.measured("hooks", words, sheet);

    expect(once).toBeGreaterThan(0);
    expect(heard).toHaveBeenCalledTimes(once);
  });

  it("comes to rest when its row goes out of sight as it lands", () => {
    send("hooks");
    landings.waiting("hooks", row);
    const hide = landings.shown("hooks");
    landings.measured("hooks", words, sheet);
    landings.lifted("hooks");
    landings.arrived("hooks");

    hide();

    expect(landings.landingOf("hooks")).toBeNull();
  });

  it("lands with no flight when the line's words were never measured", () => {
    send("hooks");
    landings.waiting("hooks", row);

    vi.advanceTimersByTime(paces.travelIn.duration + paces.touch.duration);

    expect(landings.stickers()).toEqual([]);
    expect(landings.landingOf("hooks")).toBe("landing");
  });
});

describe("a task sent while the system reduces motion", () => {
  it("lands in its row with no sticker flying, with a tap", () => {
    setReduceMotion(true);
    send("hooks");
    landings.waiting("hooks", row);
    landings.measured("hooks", words, sheet);

    expect(landings.stickers()).toEqual([]);
    vi.advanceTimersByTime(paces.touch.duration);

    expect(landings.landingOf("hooks")).toBe("landing");
    expect(tapped).toBe(1);
  });
});

describe("a task added quickly after the last", () => {
  it("drops into its place with no sticker or tap, and the chip doesn't count it", () => {
    send("hooks", true);
    landings.waiting("hooks", row);
    landings.measured("hooks", words, sheet);

    expect(landings.landingOf("hooks")).toBe("dropping");
    vi.advanceTimersByTime(paces.touch.duration);
    landings.settled("hooks");

    expect(landings.stickers()).toEqual([]);
    expect(landings.landingOf("hooks")).toBeNull();
    expect(counted).toEqual([]);
    expect(tapped).toBe(0);
  });

  it("is counted into the chip when no list in sight shows it", () => {
    send("hooks", true);
    landings.measured("hooks", words, sheet);

    vi.advanceTimersByTime(paces.touch.duration);

    expect(counted).toEqual([1]);
    expect(landings.landingOf("hooks")).toBeNull();
  });
});

describe("taking back what was sent", () => {
  function landedInSight(itemId: string) {
    send(itemId, true);
    landings.waiting(itemId, row);
    const hide = landings.shown(itemId);
    vi.advanceTimersByTime(paces.touch.duration);
    landings.settled(itemId);
    return hide;
  }

  it("sinks the rows in sight away, and removes the tasks once all have gone", () => {
    landedInSight("eggs");
    landedInSight("bread");
    const remove = vi.fn();

    landings.takeBack(["eggs", "bread"], remove);

    expect(landings.landingOf("eggs")).toBe("sinking");
    expect(landings.landingOf("bread")).toBe("sinking");
    landings.sunk("eggs");
    expect(remove).not.toHaveBeenCalled();
    landings.sunk("bread");

    expect(remove).toHaveBeenCalledTimes(1);
    expect(landings.landingOf("eggs")).toBeNull();
  });

  it("removes a sinking task whose row goes out of sight before it has sunk", () => {
    const hide = landedInSight("eggs");
    const remove = vi.fn();
    landings.takeBack(["eggs"], remove);

    hide();

    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("counts a task in the chip back out of it, and removes it at once", () => {
    send("hooks", true);
    vi.advanceTimersByTime(paces.touch.duration);
    const remove = vi.fn();

    landings.takeBack(["hooks"], remove);

    expect(counted).toEqual([1, -1]);
    expect(remove).toHaveBeenCalledTimes(1);
  });

  it("removes at once a task taken back while its sticker flies, and takes the sticker away", () => {
    send("hooks");
    landings.waiting("hooks", row);
    landings.measured("hooks", words, sheet);
    landings.lifted("hooks");
    const remove = vi.fn();

    landings.takeBack(["hooks"], remove);

    expect(remove).toHaveBeenCalledTimes(1);
    expect(landings.stickers()).toEqual([]);
    expect(landings.landingOf("hooks")).toBeNull();
    expect(counted).toEqual([]);
  });

  it("removes at once a task whose row isn't in sight, or one it never sent", () => {
    send("hooks", true);
    landings.waiting("hooks", row);
    vi.advanceTimersByTime(paces.touch.duration);
    const remove = vi.fn();

    landings.takeBack(["hooks", "elsewhere"], remove);

    expect(remove).toHaveBeenCalledTimes(1);
    expect(landings.landingOf("hooks")).toBeNull();
  });
});

describe("finding where a sent task lies", () => {
  it("gives the row of a list in sight, as it lies now", () => {
    send("hooks", true);
    const moved: Box = { ...row, top: row.top + 40 };
    landings.shown("hooks", (then) => then(moved));
    const found = vi.fn();

    landings.rowOf("hooks", found);

    expect(found).toHaveBeenCalledWith(moved);
  });

  it("gives none once no list in sight shows it, or while its row lies off the screen", () => {
    send("hooks", true);
    const hide = landings.shown("hooks", (then) => then(row));
    hide();
    send("bread", true);
    landings.shown("bread", (then) => then({ ...row, top: frame.height + 10 }));
    const found = vi.fn();

    landings.rowOf("hooks", found);
    landings.rowOf("bread", found);

    expect(found.mock.calls).toEqual([[null], [null]]);
  });
});

describe("the last task sent once the capture closes", () => {
  it("washes its row in sight a moment longer, then lets it rest", () => {
    send("hooks", true);
    landings.waiting("hooks", row);
    landings.shown("hooks", (then) => then(row));
    vi.advanceTimersByTime(paces.touch.duration);
    landings.settled("hooks");

    landings.lingers("hooks");

    expect(landings.landingOf("hooks")).toBe("lingering");
    landings.settled("hooks");
    expect(landings.landingOf("hooks")).toBeNull();
  });

  it("leaves a task with no row in sight as it was", () => {
    send("hooks", true);
    vi.advanceTimersByTime(paces.touch.duration);

    landings.lingers("hooks");

    expect(landings.landingOf("hooks")).toBeNull();
    expect(counted).toEqual([1]);
  });

  it("is taken back as any row in sight is", () => {
    send("hooks", true);
    landings.waiting("hooks", row);
    landings.shown("hooks", (then) => then(row));
    vi.advanceTimersByTime(paces.touch.duration);
    landings.lingers("hooks");
    const remove = vi.fn();

    landings.takeBack(["hooks"], remove);

    expect(landings.landingOf("hooks")).toBe("sinking");
    landings.sunk("hooks");
    expect(remove).toHaveBeenCalledTimes(1);
  });
});

describe("tasks Undo puts back", () => {
  it("come back into a list that shows them a moment after", () => {
    landings.putBack(["bulbs", "bulb under it"]);

    expect(landings.comesBack("bulbs")).toBe(true);
    expect(landings.comesBack("bulb under it")).toBe(true);
    expect(landings.comesBack("bins")).toBe(false);
  });

  it("are shown as any other once the moment has passed", () => {
    landings.putBack(["bulbs"]);

    vi.advanceTimersByTime(paces.settle.duration);

    expect(landings.comesBack("bulbs")).toBe(false);
  });
});
