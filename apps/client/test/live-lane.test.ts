import { create, type MessageInitShape } from "@bufbuild/protobuf";
import { HouseholdMessageSchema } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LiveLane, letGoWait, pointInterval, writerInList } from "../src/sync/live-lane";

const today = "day:2026-11-17";
const tomorrow = "day:2026-11-18";
const sam = "019a8f4e-5c00-7000-8000-000000000002";
const kim = "019a8f4e-5c00-7000-8000-000000000003";
const sticker = "019a8f4e-5c00-7000-8000-0000000000aa";
const otherSticker = "019a8f4e-5c00-7000-8000-0000000000ab";

type Sent = { case: string | undefined; value?: unknown };

let sent: Sent[];
let lane: LiveLane;

function say(message: MessageInitShape<typeof HouseholdMessageSchema>["message"]) {
  return lane.receive(create(HouseholdMessageSchema, { message }).message);
}

function here(pageId: string, ...members: { memberId: string; x?: number; y?: number }[]) {
  say({
    case: "here",
    value: {
      pageId,
      members: members.map(({ memberId, x, y }) =>
        x === undefined || y === undefined ? { memberId } : { memberId, position: { x, y } },
      ),
    },
  });
}

function pointed(memberId: string, x: number, y: number, stickerId = "") {
  say({ case: "pointed", value: { memberId, x, y, stickerId } });
}

function sentSince() {
  return sent.splice(0).map((message) => [message.case, message.value]);
}

function sharingPage(pageId = today) {
  lane.connected();
  lane.enter(pageId);
  here(pageId, { memberId: sam });
  sentSince();
}

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 10, 17, 20) });
  sent = [];
  lane = new LiveLane((message) => sent.push(message as Sent));
});

afterEach(() => {
  lane.disconnected();
  vi.useRealTimers();
});

describe("which page the device is on", () => {
  it("enters its page once connected", () => {
    lane.enter(today);
    expect(sentSince()).toEqual([]);

    lane.connected();

    expect(sentSince()).toEqual([["enter", { pageId: today }]]);
    expect(lane.getState().pageId).toBe(today);
  });

  it("enters each new page once", () => {
    lane.connected();

    lane.enter(today);
    lane.enter(today);
    lane.enter(tomorrow);

    expect(sentSince()).toEqual([
      ["enter", { pageId: today }],
      ["enter", { pageId: tomorrow }],
    ]);
  });

  it("leaves its page once", () => {
    lane.connected();
    lane.enter(today);
    sentSince();

    lane.leave(today);
    lane.leave(today);

    expect(sentSince()).toEqual([["leave", {}]]);
    expect(lane.getState().pageId).toBeNull();
  });

  it("stays on a page it entered after the one it's asked to leave", () => {
    lane.connected();
    lane.enter(today);
    lane.enter(tomorrow);
    sentSince();

    lane.leave(today);

    expect(sentSince()).toEqual([]);
    expect(lane.getState().pageId).toBe(tomorrow);
  });

  it("leaves its page in the background, and enters it again in the foreground", () => {
    lane.connected();
    lane.enter(today);
    sentSince();

    lane.setActive(false);
    lane.enter(tomorrow);
    lane.setActive(true);

    expect(sentSince()).toEqual([
      ["leave", {}],
      ["enter", { pageId: tomorrow }],
    ]);
  });

  it("enters its page again after connecting again", () => {
    lane.connected();
    lane.enter(today);
    sentSince();

    lane.disconnected();
    lane.connected();

    expect(sentSince()).toEqual([["enter", { pageId: today }]]);
  });

  it("enters its page again once what makes it is sent, while it's there", () => {
    lane.enter(today);
    lane.pagesMade([today]);
    lane.connected();
    sentSince();

    lane.pagesMade([tomorrow]);
    lane.pagesMade([tomorrow, today]);
    lane.setActive(false);
    lane.pagesMade([today]);

    expect(sentSince()).toEqual([
      ["enter", { pageId: today }],
      ["leave", {}],
    ]);
  });

  it("sends nothing when it isn't on a page", () => {
    lane.connected();

    lane.leave(today);
    lane.setActive(false);
    lane.setActive(true);

    expect(sentSince()).toEqual([]);
  });
});

describe("who else is on the page", () => {
  it("keeps who the household says is there, and where each last pointed", () => {
    lane.connected();
    lane.enter(today);

    here(today, { memberId: sam, x: 10, y: 20 }, { memberId: kim });

    expect(lane.getState().here).toEqual([
      { memberId: sam, position: { x: 10, y: 20 } },
      { memberId: kim, position: null },
    ]);
  });

  it("moves someone's position as they point", () => {
    sharingPage();

    pointed(sam, 30, 40);

    expect(lane.getState().here).toEqual([{ memberId: sam, position: { x: 30, y: 40 } }]);
  });

  it("ignores who is on a page it isn't on", () => {
    lane.connected();
    lane.enter(tomorrow);

    here(today, { memberId: sam });

    expect(lane.getState().here).toEqual([]);
  });

  it("forgets who is there when it leaves, goes to the background or loses its connection", () => {
    for (const away of [
      () => lane.leave(today),
      () => lane.setActive(false),
      () => lane.disconnected(),
    ]) {
      lane = new LiveLane(() => {});
      sharingPage();

      away();

      expect(lane.getState().here).toEqual([]);
    }
  });

  it("tells its listeners when something changes", () => {
    lane.connected();
    lane.enter(today);
    const listener = vi.fn();
    lane.subscribe(listener);

    here(today, { memberId: sam });
    pointed(sam, 1, 2);

    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe("where the device points", () => {
  it("sends positions only while someone else is on the page", () => {
    lane.connected();
    lane.enter(today);
    sentSince();

    lane.point(1, 2);
    here(today, { memberId: sam });
    lane.point(3, 4);
    here(today);
    vi.advanceTimersByTime(pointInterval);
    lane.point(5, 6);

    expect(sentSince()).toEqual([["point", { x: 3, y: 4 }]]);
  });

  it("sends at most 4 positions a second, the latest one last", () => {
    sharingPage();

    lane.point(1, 1);
    lane.point(2, 2);
    lane.point(3, 3);
    expect(sentSince()).toEqual([["point", { x: 1, y: 1 }]]);

    vi.advanceTimersByTime(pointInterval);
    expect(sentSince()).toEqual([["point", { x: 3, y: 3 }]]);

    vi.advanceTimersByTime(pointInterval);
    expect(sentSince()).toEqual([]);
  });

  it("drops a position waiting to be sent once it leaves the page", () => {
    sharingPage();
    lane.point(1, 1);
    lane.point(2, 2);
    sentSince();

    lane.enter(tomorrow);
    vi.advanceTimersByTime(pointInterval);

    expect(sentSince()).toEqual([["enter", { pageId: tomorrow }]]);
  });
});

describe("the sticker the device's person carries", () => {
  it("sends where it's taken, as it moves, and where it's let go, each kept while it waits", () => {
    sharingPage();
    lane.point(1, 1);

    lane.carry(sticker, { x: 2, y: 2 });
    lane.carry(sticker, { x: 3, y: 3 });
    lane.carry(sticker, { x: 4, y: 4 });
    lane.letGo();
    lane.point(5, 5);
    lane.point(6, 6);
    vi.advanceTimersByTime(4 * pointInterval);

    expect(sentSince()).toEqual([
      ["point", { x: 1, y: 1 }],
      ["point", { x: 2, y: 2, stickerId: sticker }],
      ["point", { x: 4, y: 4, stickerId: sticker }],
      ["point", { x: 4, y: 4 }],
      ["point", { x: 6, y: 6 }],
    ]);
  });

  it("takes where the sticker is carried over where the page says the device points", () => {
    sharingPage();

    lane.carry(sticker, { x: 2, y: 2 });
    lane.point(9, 9);
    vi.advanceTimersByTime(pointInterval);
    lane.letGo();

    expect(sentSince()).toEqual([
      ["point", { x: 2, y: 2, stickerId: sticker }],
      ["point", { x: 2, y: 2 }],
    ]);
  });

  it("sends nothing on letting go while it carries no sticker", () => {
    sharingPage();
    lane.point(1, 1);
    vi.advanceTimersByTime(pointInterval);
    sentSince();

    lane.letGo();
    vi.advanceTimersByTime(pointInterval);

    expect(sentSince()).toEqual([]);
  });

  it("sends nothing while nobody else is on the page", () => {
    lane.connected();
    lane.enter(today);
    sentSince();

    lane.point(1, 1);
    lane.carry(sticker, { x: 2, y: 2 });
    lane.letGo();
    vi.advanceTimersByTime(pointInterval);

    expect(sentSince()).toEqual([]);
  });

  it("forgets the sticker once the device leaves the page", () => {
    sharingPage();
    lane.carry(sticker, { x: 2, y: 2 });
    sentSince();

    lane.enter(tomorrow);
    here(tomorrow, { memberId: sam });
    vi.advanceTimersByTime(pointInterval);
    lane.point(1, 1);

    expect(sentSince()).toEqual([
      ["enter", { pageId: tomorrow }],
      ["point", { x: 1, y: 1 }],
    ]);
  });
});

describe("the stickers others carry", () => {
  it("follows a sticker from where its carrier took it", () => {
    sharingPage();

    pointed(sam, 10, 10, sticker);
    expect(lane.getPageState().carried).toEqual(
      new Map([[sticker, { memberId: sam, by: { x: 0, y: 0 }, letGo: false }]]),
    );

    pointed(sam, 15, 30, sticker);
    expect(lane.getPageState().carried).toEqual(
      new Map([[sticker, { memberId: sam, by: { x: 5, y: 20 }, letGo: false }]]),
    );
  });

  it("keeps a sticker where it was let go for a moment, then forgets it", () => {
    sharingPage();
    pointed(sam, 10, 10, sticker);

    pointed(sam, 20, 40);
    expect(lane.getPageState().carried).toEqual(
      new Map([[sticker, { memberId: sam, by: { x: 10, y: 30 }, letGo: true }]]),
    );

    vi.advanceTimersByTime(letGoWait);
    expect(lane.getPageState().carried).toEqual(new Map());
  });

  it("lets go of a sticker where its carrier takes another", () => {
    sharingPage();
    pointed(sam, 10, 10, sticker);

    pointed(sam, 30, 50, otherSticker);

    expect(lane.getPageState().carried).toEqual(
      new Map([
        [sticker, { memberId: sam, by: { x: 20, y: 40 }, letGo: true }],
        [otherSticker, { memberId: sam, by: { x: 0, y: 0 }, letGo: false }],
      ]),
    );
  });

  it("follows a sticker taken again while it waits where it was let go", () => {
    sharingPage();
    pointed(sam, 10, 10, sticker);
    pointed(sam, 20, 40);

    pointed(sam, 20, 40, sticker);
    pointed(sam, 25, 45, sticker);
    vi.advanceTimersByTime(letGoWait);

    expect(lane.getPageState().carried).toEqual(
      new Map([[sticker, { memberId: sam, by: { x: 5, y: 5 }, letGo: false }]]),
    );
  });

  it("lets go of a sticker whose carrier leaves, or once the day's limit is reached", () => {
    for (const away of [
      () => here(today, { memberId: kim }),
      () => say({ case: "liveLimit", value: {} }),
    ]) {
      lane = new LiveLane(() => {});
      sharingPage();
      pointed(sam, 10, 10, sticker);
      pointed(sam, 12, 14, sticker);

      away();

      expect(lane.getPageState().carried).toEqual(
        new Map([[sticker, { memberId: sam, by: { x: 2, y: 4 }, letGo: true }]]),
      );
    }
  });

  it("gives a sticker to whoever took it last", () => {
    lane.connected();
    lane.enter(today);
    here(today, { memberId: sam }, { memberId: kim });
    pointed(kim, 0, 0, sticker);

    pointed(sam, 10, 10, sticker);
    pointed(kim, 5, 5);

    expect(lane.getPageState().carried).toEqual(
      new Map([[sticker, { memberId: sam, by: { x: 0, y: 0 }, letGo: false }]]),
    );
  });

  it("forgets them when it leaves, goes to the background or loses its connection", () => {
    for (const away of [
      () => lane.leave(today),
      () => lane.setActive(false),
      () => lane.disconnected(),
    ]) {
      lane = new LiveLane(() => {});
      sharingPage();
      pointed(sam, 10, 10, sticker);

      away();

      expect(lane.getPageState().carried).toEqual(new Map());
    }
  });
});

describe("the daily limit for positions", () => {
  it("stops sending positions until midnight UTC, and hides where others pointed", () => {
    sharingPage();
    pointed(sam, 1, 2);

    say({ case: "liveLimit", value: {} });
    lane.point(1, 1);

    expect(sentSince()).toEqual([]);
    expect(lane.getState()).toMatchObject({
      limited: true,
      here: [{ memberId: sam, position: null }],
    });
  });

  it("sends positions again from midnight UTC, and says so", () => {
    sharingPage();
    say({ case: "liveLimit", value: {} });
    const listener = vi.fn();
    lane.subscribe(listener);

    vi.advanceTimersByTime(Date.UTC(2026, 10, 18) - Date.now() - 1);
    expect(lane.getState().limited).toBe(true);
    vi.advanceTimersByTime(1);
    lane.point(1, 1);

    expect(listener).toHaveBeenCalled();
    expect(lane.getState().limited).toBe(false);
    expect(sentSince()).toEqual([["point", { x: 1, y: 1 }]]);
  });

  it("leaves out where others pointed when the household says so on entering", () => {
    lane.connected();
    lane.enter(today);
    say({ case: "liveLimit", value: {} });

    here(today, { memberId: sam, x: 1, y: 2 });

    expect(lane.getState().here).toEqual([{ memberId: sam, position: null }]);
  });

  it("takes the household passing positions on again as the limit lifting", () => {
    sharingPage();
    say({ case: "liveLimit", value: {} });

    pointed(sam, 1, 2);
    lane.point(3, 4);

    expect(lane.getState().limited).toBe(false);
    expect(sentSince()).toEqual([["point", { x: 3, y: 4 }]]);
  });
});

describe("the line the device's person writes in", () => {
  const shopping = "019a8f4e-5c00-7000-8000-00000000000a";
  const milk = "019a8f4e-5c00-7000-8000-00000000000b";

  function onPage() {
    lane.connected();
    lane.enter(today);
    sentSince();
  }

  it("locks each line its person writes in, which moves their lock there", () => {
    onPage();

    lane.write(shopping);
    lane.write(shopping);
    lane.write(milk);

    expect(sentSince()).toEqual([
      ["lock", { lineId: shopping }],
      ["lock", { lineId: milk }],
    ]);
  });

  it("unlocks the line once its person leaves it, unless they're already in another", () => {
    onPage();
    lane.write(shopping);
    lane.write(milk);
    sentSince();

    lane.stopWriting(shopping);
    lane.stopWriting(milk);
    lane.write(null);

    expect(sentSince()).toEqual([["unlock", { lineId: milk }]]);
  });

  it("locks the line again while its person types, at most every 5 seconds", () => {
    onPage();
    lane.write(shopping);
    sentSince();

    lane.typed(shopping);
    vi.advanceTimersByTime(4999);
    lane.typed(shopping);
    expect(sentSince()).toEqual([]);

    vi.advanceTimersByTime(1);
    lane.typed(shopping);
    lane.typed(shopping);
    expect(sentSince()).toEqual([["lock", { lineId: shopping }]]);
  });

  it("locks a line its person types in that it doesn't hold", () => {
    onPage();

    lane.typed(shopping);

    expect(sentSince()).toEqual([["lock", { lineId: shopping }]]);
  });

  it("locks the line again on coming back to the foreground, and on connecting again", () => {
    onPage();
    lane.write(shopping);
    sentSince();

    lane.setActive(false);
    lane.setActive(true);
    lane.disconnected();
    lane.connected();

    expect(sentSince()).toEqual([
      ["leave", {}],
      ["enter", { pageId: today }],
      ["lock", { lineId: shopping }],
      ["enter", { pageId: today }],
      ["lock", { lineId: shopping }],
    ]);
  });

  it("locks nothing until it's on a page, then the line its person is in", () => {
    lane.enter(today);

    lane.write(shopping);
    expect(sentSince()).toEqual([]);
    lane.connected();

    expect(sentSince()).toEqual([
      ["enter", { pageId: today }],
      ["lock", { lineId: shopping }],
    ]);
  });

  it("locks the line its person is in on its page again once what makes the page is sent", () => {
    onPage();
    lane.write(shopping);
    sentSince();

    lane.pagesMade([today]);

    expect(sentSince()).toEqual([
      ["enter", { pageId: today }],
      ["lock", { lineId: shopping }],
    ]);
  });

  it("leaves its person's line behind with the page", () => {
    for (const away of [() => lane.leave(today), () => lane.enter(tomorrow)]) {
      onPage();
      lane.write(shopping);
      away();
      sentSince();

      lane.write(null);
      lane.connected();

      expect(sentSince().filter(([kind]) => kind !== "enter")).toEqual([]);
    }
  });
});

describe("the lines others write in", () => {
  const shopping = "019a8f4e-5c00-7000-8000-00000000000a";

  function locks(pageId: string, ...lines: { lineId: string; memberId: string }[]) {
    say({ case: "locks", value: { pageId, lines } });
  }

  it("keeps who the household says is writing in which line of its page", () => {
    lane.connected();
    lane.enter(today);

    locks(today, { lineId: shopping, memberId: sam });
    expect(lane.getState().held).toEqual([{ lineId: shopping, memberId: sam }]);

    locks(today);
    expect(lane.getState().held).toEqual([]);
  });

  it("keeps its page's state the same while the household repeats who is writing where", () => {
    lane.connected();
    lane.enter(today);
    locks(today);
    const page = lane.getPageState();

    locks(today);

    expect(lane.getPageState()).toBe(page);
  });

  it("ignores the lines of a page it isn't on", () => {
    lane.connected();
    lane.enter(tomorrow);

    locks(today, { lineId: shopping, memberId: sam });

    expect(lane.getState().held).toEqual([]);
  });

  it("forgets them when it leaves, goes to the background or loses its connection", () => {
    for (const away of [
      () => lane.leave(today),
      () => lane.setActive(false),
      () => lane.disconnected(),
    ]) {
      lane = new LiveLane(() => {});
      lane.connected();
      lane.enter(today);
      locks(today, { lineId: shopping, memberId: sam });

      away();

      expect(lane.getState().held).toEqual([]);
    }
  });
});

describe("the space's list the device is in", () => {
  const home = "019a8f4e-5c00-7000-8000-0000000000c1";
  const garden = "019a8f4e-5c00-7000-8000-0000000000c2";

  function inList(spaceId: string, ...members: string[]) {
    say({
      case: "here",
      value: { listSpaceId: spaceId, members: members.map((memberId) => ({ memberId })) },
    });
  }

  it("enters its list and its page in one message, and leaves both once", () => {
    lane.connected();

    lane.enterList(home);
    lane.enter(today);
    lane.enterList(garden);
    lane.leaveList(home);
    lane.leave(today);
    lane.leaveList(garden);

    expect(sentSince()).toEqual([
      ["enter", { pageId: "", listSpaceId: home }],
      ["enter", { pageId: today, listSpaceId: home }],
      ["enter", { pageId: today, listSpaceId: garden }],
      ["enter", { pageId: "", listSpaceId: garden }],
      ["leave", {}],
    ]);
  });

  it("stays in a list while another view still shows it", () => {
    lane.connected();
    lane.enterList(home);
    lane.enterList(home);
    sentSince();

    lane.leaveList(home);
    expect(sentSince()).toEqual([]);
    lane.leaveList(home);
    expect(sentSince()).toEqual([["leave", {}]]);
  });

  it("goes back to the list another view shows once the one it moved to closes", () => {
    lane.connected();
    lane.enterList(home);
    lane.enterList(garden);
    sentSince();

    lane.leaveList(garden);

    expect(sentSince()).toEqual([["enter", { pageId: "", listSpaceId: home }]]);
  });

  it("keeps its list's state the same while only its page changes", () => {
    lane.connected();
    lane.enter(today);
    lane.enterList(home);
    inList(home, sam);
    const list = lane.getListState();
    const page = lane.getPageState();

    here(today, { memberId: kim });

    expect(lane.getPageState()).not.toBe(page);
    expect(lane.getListState()).toBe(list);
  });

  it("leaves its list with its page in the background, and enters both again in the foreground", () => {
    lane.connected();
    lane.enter(today);
    lane.enterList(home);
    sentSince();

    lane.setActive(false);
    lane.setActive(true);

    expect(sentSince()).toEqual([
      ["leave", {}],
      ["enter", { pageId: today, listSpaceId: home }],
    ]);
  });

  it("keeps who else is in its list apart from who is on its page", () => {
    lane.connected();
    lane.enter(today);
    lane.enterList(home);

    inList(home, sam);
    here(today, { memberId: kim });
    inList(garden, kim);

    expect(lane.getState()).toMatchObject({
      inList: [sam],
      here: [{ memberId: kim, position: null }],
      listSpaceId: home,
    });
  });

  it("keeps who is writing in which line of its list apart from its page's", () => {
    const seeds = "019a8f4e-5c00-7000-8000-0000000000d1";
    lane.connected();
    lane.enter(today);
    lane.enterList(home);

    say({ case: "locks", value: { listSpaceId: home, lines: [{ lineId: seeds, memberId: sam }] } });

    expect(lane.getState().listHeld).toEqual([{ lineId: seeds, memberId: sam }]);
    expect(lane.getState().held).toEqual([]);
  });

  it("keeps its list's state the same while the household repeats who is there and writing", () => {
    const seeds = "019a8f4e-5c00-7000-8000-0000000000d1";
    lane.connected();
    lane.enterList(home);
    inList(home, sam);
    say({ case: "locks", value: { listSpaceId: home, lines: [{ lineId: seeds, memberId: sam }] } });
    const list = lane.getListState();

    inList(home, sam);
    say({ case: "locks", value: { listSpaceId: home, lines: [{ lineId: seeds, memberId: sam }] } });
    expect(lane.getListState()).toBe(list);

    say({ case: "locks", value: { listSpaceId: home, lines: [{ lineId: seeds, memberId: kim }] } });
    expect(lane.getListState().listHeld).toEqual([{ lineId: seeds, memberId: kim }]);
  });

  it("forgets who is in the list when it leaves it, and enters it again after connecting", () => {
    lane.connected();
    lane.enterList(home);
    inList(home, sam);

    lane.leaveList(home);
    expect(lane.getState().inList).toEqual([]);
    lane.enterList(home);
    lane.disconnected();
    lane.connected();

    expect(sentSince().at(-1)).toEqual(["enter", { pageId: "", listSpaceId: home }]);
  });

  it("locks the list's lines its person writes in, and leaves them behind with the list", () => {
    const seeds = "019a8f4e-5c00-7000-8000-0000000000d1";
    lane.connected();
    lane.enterList(home);
    lane.enter(today);
    sentSince();

    lane.write(seeds, "list");
    lane.leave(today);
    expect(sentSince()).toEqual([
      ["lock", { lineId: seeds }],
      ["enter", { pageId: "", listSpaceId: home }],
    ]);

    lane.enterList(garden);
    lane.write(null);
    expect(sentSince()).toEqual([["enter", { pageId: "", listSpaceId: garden }]]);
  });

  it("enters its page again with its list once what makes the page is sent, locking no list line", () => {
    const seeds = "019a8f4e-5c00-7000-8000-0000000000d1";
    lane.connected();
    lane.enterList(home);
    lane.enter(today);
    lane.write(seeds, "list");
    sentSince();

    lane.pagesMade([today]);

    expect(sentSince()).toEqual([["enter", { pageId: today, listSpaceId: home }]]);
  });
});

describe("what the device's person types", () => {
  const home = "019a8f4e-5c00-7000-8000-0000000000c1";
  const seeds = "019a8f4e-5c00-7000-8000-0000000000d1";

  function writingWithSomeone() {
    lane.connected();
    lane.enterList(home);
    say({ case: "here", value: { listSpaceId: home, members: [{ memberId: sam }] } });
    lane.write(seeds, "list");
    sentSince();
  }

  it("sends what's typed and where the caret is only while someone else is in the list", () => {
    lane.connected();
    lane.enterList(home);
    lane.write(seeds, "list");
    sentSince();

    lane.showTyping(seeds, "Seeds", 5);
    expect(sentSince()).toEqual([]);

    say({ case: "here", value: { listSpaceId: home, members: [{ memberId: sam }] } });
    expect(sentSince()).toEqual([["typing", { lineId: seeds, text: "Seeds", caret: 5 }]]);
  });

  it("sends what's typed on its page only while someone else is on the page", () => {
    const block = "019a8f4e-5c00-7000-8000-0000000000e1";
    lane.connected();
    lane.enter(today);
    lane.enterList(home);
    say({ case: "here", value: { listSpaceId: home, members: [{ memberId: sam }] } });
    lane.write(block);
    sentSince();

    lane.showTyping(block, "Seeds", 5);
    expect(sentSince()).toEqual([]);

    here(today, { memberId: kim });
    expect(sentSince()).toEqual([["typing", { lineId: block, text: "Seeds", caret: 5 }]]);
  });

  it("sends at most 4 a second, the latest last, and nothing that didn't change", () => {
    writingWithSomeone();

    lane.showTyping(seeds, "S", 1);
    lane.showTyping(seeds, "Se", 2);
    lane.showTyping(seeds, "See", 3);
    expect(sentSince()).toEqual([["typing", { lineId: seeds, text: "S", caret: 1 }]]);

    vi.advanceTimersByTime(pointInterval);
    lane.showTyping(seeds, "See", 3);
    vi.advanceTimersByTime(pointInterval);
    expect(sentSince()).toEqual([["typing", { lineId: seeds, text: "See", caret: 3 }]]);
  });

  it("sends a caret that moves without typing", () => {
    writingWithSomeone();
    lane.showTyping(seeds, "Seeds", 5);
    vi.advanceTimersByTime(pointInterval);
    sentSince();

    lane.showTyping(seeds, "Seeds", 2);

    expect(sentSince()).toEqual([["typing", { lineId: seeds, text: "Seeds", caret: 2 }]]);
  });

  it("sends nothing for a line its person isn't writing in, nor once they leave it", () => {
    writingWithSomeone();
    lane.showTyping(seeds, "S", 1);
    lane.showTyping(seeds, "Se", 2);

    lane.write(null);
    lane.showTyping(seeds, "See", 3);
    vi.advanceTimersByTime(pointInterval);

    expect(sentSince()).toEqual([
      ["typing", { lineId: seeds, text: "S", caret: 1 }],
      ["unlock", { lineId: seeds }],
    ]);
  });

  it("sends nothing once the day's limit is reached, and locks the line as its person types", () => {
    writingWithSomeone();
    say({ case: "liveLimit", value: {} });

    lane.showTyping(seeds, "Seeds", 5);
    vi.advanceTimersByTime(5000);
    lane.typed(seeds, "list");

    expect(sentSince()).toEqual([["lock", { lineId: seeds }]]);
  });

  it("takes sending what's typed as saying the line is still theirs", () => {
    writingWithSomeone();
    vi.advanceTimersByTime(4000);
    lane.showTyping(seeds, "Seeds", 5);
    sentSince();

    vi.advanceTimersByTime(4000);
    lane.typed(seeds, "list");

    expect(sentSince()).toEqual([]);
  });
});

describe("what others type", () => {
  const home = "019a8f4e-5c00-7000-8000-0000000000c1";
  const seeds = "019a8f4e-5c00-7000-8000-0000000000d1";

  function heldBy(memberId: string | null) {
    const lines = memberId === null ? [] : [{ lineId: seeds, memberId }];
    say({ case: "locks", value: { listSpaceId: home, lines } });
  }

  function typed(memberId: string, text: string, caret: number) {
    say({ case: "typed", value: { memberId, lineId: seeds, text, caret } });
  }

  beforeEach(() => {
    lane.connected();
    lane.enterList(home);
  });

  it("keeps the latest each writer typed in a line they hold", () => {
    heldBy(sam);

    typed(sam, "Se", 2);
    typed(sam, "Seeds", 5);

    expect(lane.getState().liveLines.get(seeds)).toEqual({
      memberId: sam,
      text: "Seeds",
      caret: 5,
    });
  });

  it("forgets it once the writer no longer holds the line, or the device leaves the list", () => {
    heldBy(sam);
    typed(sam, "Seeds", 5);
    heldBy(kim);
    expect(lane.getState().liveLines.size).toBe(0);

    typed(kim, "Bulbs", 5);
    lane.leaveList(home);
    expect(lane.getState().liveLines.size).toBe(0);
  });
});

describe("who else writes in a line of the device's list", () => {
  const home = "019a8f4e-5c00-7000-8000-0000000000c1";
  const garden = "019a8f4e-5c00-7000-8000-0000000000c2";
  const seeds = "019a8f4e-5c00-7000-8000-0000000000d1";
  const bulbs = "019a8f4e-5c00-7000-8000-0000000000d2";

  beforeEach(() => {
    lane.connected();
    lane.enterList(home);
  });

  it("is the member holding the line, before they type", () => {
    say({ case: "locks", value: { listSpaceId: home, lines: [{ lineId: seeds, memberId: sam }] } });

    expect(writerInList(lane.getListState(), home, seeds)).toEqual({ memberId: sam, typed: null });
  });

  it("comes with what they've typed in the line", () => {
    say({ case: "locks", value: { listSpaceId: home, lines: [{ lineId: seeds, memberId: sam }] } });
    say({ case: "typed", value: { memberId: sam, lineId: seeds, text: "Seeds", caret: 5 } });

    expect(writerInList(lane.getListState(), home, seeds)).toEqual({
      memberId: sam,
      typed: "Seeds",
    });
  });

  it("is nobody in a line nobody else holds", () => {
    say({ case: "locks", value: { listSpaceId: home, lines: [{ lineId: seeds, memberId: sam }] } });

    expect(writerInList(lane.getListState(), home, bulbs)).toBeNull();
  });

  it("is nobody in another space's list, whose locks the device doesn't hear", () => {
    say({ case: "locks", value: { listSpaceId: home, lines: [{ lineId: seeds, memberId: sam }] } });

    expect(writerInList(lane.getListState(), garden, seeds)).toBeNull();
  });

  it("is nobody once the device leaves the list", () => {
    say({ case: "locks", value: { listSpaceId: home, lines: [{ lineId: seeds, memberId: sam }] } });

    lane.leaveList(home);

    expect(writerInList(lane.getListState(), home, seeds)).toBeNull();
  });
});

describe("what others type on the page", () => {
  it("keeps it with the page's state, not the list's", () => {
    const block = "019a8f4e-5c00-7000-8000-0000000000e1";
    lane.connected();
    lane.enter(today);
    say({ case: "locks", value: { pageId: today, lines: [{ lineId: block, memberId: sam }] } });

    say({ case: "typed", value: { memberId: sam, lineId: block, text: "Seeds", caret: 5 } });

    expect(lane.getPageState().liveLines.get(block)).toEqual({
      memberId: sam,
      text: "Seeds",
      caret: 5,
    });
    expect(lane.getListState().liveLines.size).toBe(0);
  });
});

describe("messages", () => {
  it("keeps only the live lane's messages", () => {
    expect(say({ case: "welcome", value: { seq: 1n } })).toBe(false);
    expect(say({ case: "liveLimit", value: {} })).toBe(true);
    expect(say({ case: "locks", value: { pageId: today } })).toBe(true);
  });
});
