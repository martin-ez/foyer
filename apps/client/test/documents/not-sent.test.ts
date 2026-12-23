import { beforeEach, describe, expect, it } from "vitest";
import { ownPageFacts, wayToOwnPage } from "../../src/documents/household/own-pages";
import {
  doneWords,
  type KeptNotSent,
  type NotSent,
  NotSentList,
  notSentWords,
} from "../../src/documents/not-sent/not-sent";

const milk: NotSent = { id: "milk", words: "Adding “Milk”", times: 1, at: 1 };
const drawing: NotSent = { id: "drawing", words: "Drawing", times: 12, at: 2 };

let kept: NotSent[];
let list: NotSentList;

const onDevice: KeptNotSent = {
  load: async () => [...kept],
  forget: (id) => {
    kept = kept.filter((each) => each.id !== id);
  },
  keepAgain: (id) => {
    kept.push(...[milk, drawing].filter((each) => each.id === id));
  },
};

beforeEach(async () => {
  kept = [milk, drawing];
  list = new NotSentList();
  await list.open(onDevice);
});

describe("the list of what was never sent", () => {
  it("holds everything the device kept", () => {
    expect(list.all.get()).toEqual([milk, drawing]);
    expect(list.ticked.get().size).toBe(0);
  });

  it("forgets what's ticked off, and still lists it", () => {
    list.tick(milk.id);

    expect(kept).toEqual([drawing]);
    expect(list.all.get()).toEqual([milk, drawing]);
    expect([...list.ticked.get()]).toEqual([milk.id]);
  });

  it("keeps again what's unticked", () => {
    list.tick(milk.id);
    list.tick(milk.id);

    expect(kept).toContain(milk);
    expect(list.ticked.get().size).toBe(0);
  });

  it("empties once nobody is signed in, even while it was still being read", async () => {
    const reading = list.open(onDevice);
    await list.open(null);
    await reading;

    expect(list.all.get()).toEqual([]);
  });
});

describe("its words", () => {
  it("say how many there are, and nothing for none", () => {
    expect(notSentWords(0)).toBeNull();
    expect(notSentWords(1)).toBe("1 change wasn’t sent before the switch");
    expect(notSentWords(3)).toBe("3 changes weren’t sent before the switch");
  });

  it("say when each was done, and how many times", () => {
    const when = { day: "Today", time: "9:05" };

    expect(doneWords({ ...when, times: 1 })).toBe("Today, 9:05");
    expect(doneWords({ ...when, times: 12 })).toBe("12 times, last Today, 9:05");
  });
});

describe("its page", () => {
  it("opens from Today, so Back returns there", () => {
    expect(wayToOwnPage("not-sent")?.map(({ id }) => id)).toEqual(["today", "not-sent"]);
    expect(ownPageFacts("not-sent")?.name).toBe("Not sent");
  });
});
