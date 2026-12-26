import { create, fromBinary, type MessageInitShape, toBinary } from "@bufbuild/protobuf";
import { change, newId } from "@foyer/shared";
import { LineKind } from "@foyer/shared/gen/foyer/documents/v1/line_pb";
import {
  DeviceMessageSchema,
  HouseholdMessageSchema,
} from "@foyer/shared/gen/foyer/documents/v1/sync_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConnectionState, SocketEvents } from "../src/sync/connection";
import { memoryStorage } from "../src/sync/storage";
import { restAfter, Sync } from "../src/sync/sync";

const second = 1000;
const hour = 60 * 60 * second;
const me = newId();
const home = newId();

let household: PretendHousehold;
let sync: Sync;
let states: ConnectionState[];

class PretendHousehold {
  readonly connections: { events: SocketEvents; closed: boolean }[] = [];
  answersChanges = true;

  connect(events: SocketEvents) {
    const connection = { events, closed: false };
    this.connections.push(connection);
    return {
      send: (data: string | Uint8Array) => this.#answer(events, data),
      close: () => {
        connection.closed = true;
      },
    };
  }

  get latest() {
    const connection = this.connections.at(-1);
    if (!connection) throw new Error("The app never connected.");
    return connection;
  }

  welcome() {
    const { events } = this.latest;
    events.opened();
    say(events, { case: "welcome", value: { memberId: me, generation: "one" } });
  }

  #answer(events: SocketEvents, data: string | Uint8Array) {
    if (typeof data === "string") return;
    const { message } = fromBinary(DeviceMessageSchema, data);
    if (message.case === "pull") {
      say(events, { case: "pullReply", value: { rows: [], cursor: 1n, done: true } });
    }
    if (message.case !== "push" || !this.answersChanges) return;
    const results = message.value.changes.map(({ changeId }) => ({
      changeId,
      result: { case: "seq" as const, value: 1n },
    }));
    say(events, { case: "pushReply", value: { results } });
  }
}

function say(
  events: SocketEvents,
  message: MessageInitShape<typeof HouseholdMessageSchema>["message"],
) {
  events.received(toBinary(HouseholdMessageSchema, create(HouseholdMessageSchema, { message })));
}

function addLine() {
  const value = { lineId: newId(), parentId: home, kind: LineKind.TEXT, text: "Bread" };
  sync.make(change({ case: "lineCreate", value }));
}

function stopTimersFor(time: number) {
  vi.setSystemTime(Date.now() + time);
}

beforeEach(async () => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 22, 9) });
  vi.spyOn(Math, "random").mockReturnValue(0);
  household = new PretendHousehold();
  sync = new Sync({
    memberId: me,
    storage: memoryStorage(),
    openSocket: (_, events) => household.connect(events),
    uploadPicture: async () => null,
  });
  await sync.start();
  household.welcome();
  states = [];
  sync.subscribe(() => {
    const { connection } = sync.state;
    if (states.at(-1) !== connection) states.push(connection);
  });
});

afterEach(async () => {
  await sync.stop();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("an app that goes out of sight", () => {
  it("closes its connection after a moment, and opens it as it comes back", () => {
    sync.setInSight(false);
    vi.advanceTimersByTime(restAfter);
    expect(household.latest.closed).toBe(true);
    vi.advanceTimersByTime(hour);
    expect(household.connections).toHaveLength(1);

    sync.setInSight(true);
    household.welcome();

    expect(household.connections).toHaveLength(2);
    expect(states).toEqual(["opening", "open"]);
  });

  it("keeps its connection when it's back sooner", () => {
    sync.setInSight(false);
    vi.advanceTimersByTime(restAfter - 1);
    sync.setInSight(true);
    vi.advanceTimersByTime(10 * second);

    expect(household.latest.closed).toBe(false);
    expect(household.connections).toHaveLength(1);
  });

  it("closes its connection only once what someone did is sent", () => {
    household.answersChanges = false;
    addLine();
    sync.setInSight(false);
    vi.advanceTimersByTime(5 * restAfter);
    expect(household.latest.closed).toBe(false);

    household.answersChanges = true;
    household.latest.events.closed(1006);
    vi.advanceTimersByTime(second);
    household.welcome();
    expect(sync.state.waiting.count).toBe(0);
    vi.advanceTimersByTime(restAfter);

    expect(household.latest.closed).toBe(true);
  });

  it("comes back to a new connection when the device stopped it before it closed the old one", () => {
    const cut = household.latest;
    sync.setInSight(false);
    stopTimersFor(hour);

    sync.setInSight(true);
    cut.events.closed(1006);
    household.welcome();

    expect(household.connections).toHaveLength(2);
    expect(states).toEqual(["opening", "open"]);
  });

  it("comes back without being lost when its tries failed meanwhile and the first one still does", () => {
    household.answersChanges = false;
    addLine();
    sync.setInSight(false);
    for (const wait of [1, 2, 4, 8]) {
      household.latest.events.closed(1006);
      vi.advanceTimersByTime(wait * second);
    }
    household.latest.events.closed(1006);
    stopTimersFor(hour);
    states = [];

    sync.setInSight(true);
    household.latest.events.closed(1006);
    vi.advanceTimersByTime(second);
    household.welcome();

    expect(states).toEqual(["opening", "open"]);
  });
});

describe("a network that's back while the app is out of sight", () => {
  beforeEach(() => {
    household.answersChanges = false;
  });

  it("leaves its connection closed", () => {
    sync.setInSight(false);
    vi.advanceTimersByTime(restAfter);

    sync.tryNow();

    expect(household.connections).toHaveLength(1);
  });

  it("connects at once when what someone did waits to be sent", () => {
    addLine();
    sync.setInSight(false);
    sync.breakOff();

    sync.tryNow();

    expect(household.connections).toHaveLength(2);
  });
});
