import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import { syncCloseCodes } from "@foyer/shared";
import {
  DeviceMessageSchema,
  type HouseholdMessage,
  HouseholdMessageSchema,
} from "@foyer/shared/gen/foyer/documents/v1/sync_pb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Connection, type ConnectionState, type SocketEvents } from "../src/sync/connection";

const second = 1000;
const minute = 60 * second;
const hour = 60 * minute;
const evening = Date.UTC(2026, 11, 22, 21);

let sockets: FakeSocket[];
let states: ConnectionState[];
let received: HouseholdMessage["message"]["case"][];
let connection: Connection;

class FakeSocket {
  readonly sent: (string | Uint8Array)[] = [];
  closed = false;

  constructor(readonly events: SocketEvents) {}

  welcome(): void {
    const value = { memberId: "alex", generation: "one" };
    const welcome = create(HouseholdMessageSchema, { message: { case: "welcome", value } });
    this.events.opened();
    this.events.received(toBinary(HouseholdMessageSchema, welcome));
  }
}

beforeEach(() => {
  vi.useFakeTimers({ now: evening });
  vi.spyOn(Math, "random").mockReturnValue(0);
  sockets = [];
  states = [];
  received = [];
  const openSocket = (_: string, events: SocketEvents) => {
    const socket = new FakeSocket(events);
    sockets.push(socket);
    return {
      send: (data: string | Uint8Array) => socket.sent.push(data),
      close: () => {
        socket.closed = true;
      },
    };
  };
  connection = new Connection("phone", openSocket, {
    received: (message) => received.push(message.case),
    changed: (state) => states.push(state),
  });
  connection.open();
});

afterEach(() => {
  connection.end();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function latest(): FakeSocket {
  const socket = sockets.at(-1);
  if (!socket) throw new Error("No connection was opened.");
  return socket;
}

describe("a connection", () => {
  it("is open once the household welcomes the device, and carries messages both ways", () => {
    expect(connection.send({ case: "letGo", value: {} })).toBe(false);

    latest().welcome();

    expect(states).toEqual(["open"]);
    expect(received).toEqual(["welcome"]);
    expect(connection.send({ case: "hold", value: { lineId: "milk" } })).toBe(true);
    const sent = fromBinary(DeviceMessageSchema, latest().sent[0] as Uint8Array);
    expect(sent.message).toMatchObject({ case: "hold", value: { lineId: "milk" } });
  });

  it("is opened again when it drops, waiting longer each time, up to half a minute", () => {
    const waits = [1, 2, 4, 8, 16, 30, 30].map((wait) => wait * second);
    for (const [tries, wait] of waits.entries()) {
      latest().events.closed(1006);
      expect(connection.state).toBe("lost");
      vi.advanceTimersByTime(wait - 1);
      expect(sockets).toHaveLength(tries + 1);
      vi.advanceTimersByTime(1);
      expect(sockets).toHaveLength(tries + 2);
    }
  });

  it("starts again from short waits only after it has lasted", () => {
    latest().events.closed(1006);
    vi.advanceTimersByTime(second);
    latest().welcome();
    latest().events.closed(1006);
    vi.advanceTimersByTime(2 * second - 1);
    expect(sockets).toHaveLength(2);
    vi.advanceTimersByTime(1);
    latest().welcome();
    vi.advanceTimersByTime(30 * second);

    latest().events.closed(1006);
    vi.advanceTimersByTime(second);

    expect(sockets).toHaveLength(4);
  });

  it("is tried at once when asked, instead of after the wait", () => {
    latest().events.closed(1006);

    connection.open();

    expect(sockets).toHaveLength(2);
    vi.advanceTimersByTime(10 * second);
    expect(sockets).toHaveLength(2);
  });

  it("is given up when the household doesn't answer in time", () => {
    vi.advanceTimersByTime(15 * second);

    expect(latest().closed).toBe(true);
    expect(connection.state).toBe("lost");
  });

  it("is given up when the household goes silent, but not while it answers", () => {
    latest().welcome();
    for (let passed = 0; passed < 5; passed += 1) {
      vi.advanceTimersByTime(30 * second);
      expect(latest().sent.at(-1)).toBe("ping");
      latest().events.received("pong");
    }
    expect(connection.state).toBe("open");

    vi.advanceTimersByTime(90 * second);

    expect(sockets[0]?.closed).toBe(true);
    expect(connection.state).toBe("lost");
  });

  it("is lost at once when it's broken off, and tried again as after any loss", () => {
    const old = latest();
    old.welcome();

    connection.breakOff();

    expect(old.closed).toBe(true);
    expect(states).toEqual(["open", "lost"]);
    vi.advanceTimersByTime(second);
    expect(sockets).toHaveLength(2);
    latest().welcome();
    expect(connection.state).toBe("open");
  });

  it("is lost at once when it's broken off while being opened", () => {
    connection.breakOff();

    expect(latest().closed).toBe(true);
    expect(connection.state).toBe("lost");
  });

  it("goes on resting when it's broken off meanwhile", () => {
    latest().welcome();
    connection.rest();

    connection.breakOff();
    vi.advanceTimersByTime(hour);

    expect(connection.state).toBe("opening");
    expect(sockets).toHaveLength(1);
  });

  it("isn't opened again once nobody is signed in", () => {
    latest().events.closed(syncCloseCodes.signedOut);

    connection.open();
    connection.breakOff();
    vi.advanceTimersByTime(hour);

    expect(connection.state).toBe("ended");
    expect(sockets).toHaveLength(1);
  });

  it("rests until it's asked to open, whatever its old socket still says", () => {
    const old = latest();
    old.welcome();

    connection.rest();
    old.events.closed(1006);
    vi.advanceTimersByTime(hour);

    expect(old.closed).toBe(true);
    expect(sockets).toHaveLength(1);
    connection.open();
    expect(sockets).toHaveLength(2);
  });

  it("isn't lost after a rest until a second try fails", () => {
    latest().welcome();
    connection.rest();
    connection.open();

    latest().events.closed(1006);
    expect(connection.state).toBe("opening");
    vi.advanceTimersByTime(second);
    expect(sockets).toHaveLength(3);

    latest().events.closed(1006);
    expect(connection.state).toBe("lost");
  });

  it("is lost at once after a rest when it's broken off", () => {
    connection.rest();
    connection.open();

    connection.breakOff();

    expect(connection.state).toBe("lost");
  });

  it("starts again from short waits after a rest", () => {
    latest().events.closed(1006);
    vi.advanceTimersByTime(second);
    latest().events.closed(1006);
    connection.rest();
    connection.open();
    const tries = sockets.length;

    latest().events.closed(1006);
    vi.advanceTimersByTime(second);

    expect(sockets).toHaveLength(tries + 1);
  });
});

describe("trying to connect now", () => {
  it("doesn't wait for the next try, and starts again from short waits", () => {
    for (const wait of [1, 2, 4]) {
      latest().events.closed(1006);
      vi.advanceTimersByTime(wait * second);
    }
    latest().events.closed(1006);

    connection.tryNow();
    expect(sockets).toHaveLength(5);

    latest().events.closed(1006);
    vi.advanceTimersByTime(second);
    expect(sockets).toHaveLength(6);
  });

  it("replaces a try that takes too long, but not one that just started", () => {
    const stuck = latest();
    connection.tryNow();
    expect(sockets).toHaveLength(1);

    vi.advanceTimersByTime(3 * second);
    connection.tryNow();

    expect(stuck.closed).toBe(true);
    expect(sockets).toHaveLength(2);
    latest().welcome();
    expect(connection.state).toBe("open");
  });

  it("leaves a connection that's open as it is", () => {
    latest().welcome();
    vi.advanceTimersByTime(10 * second);

    connection.tryNow();

    expect(latest().closed).toBe(false);
    expect(sockets).toHaveLength(1);
  });

  it("does nothing once nobody is signed in", () => {
    latest().events.closed(syncCloseCodes.signedOut);

    connection.tryNow();

    expect(connection.state).toBe("ended");
    expect(sockets).toHaveLength(1);
  });
});

describe("a daily limit", () => {
  it("is waited out until midnight UTC", () => {
    latest().welcome();
    latest().events.closed(syncCloseCodes.limitReached);
    expect(connection.state).toBe("limited");

    vi.advanceTimersByTime(3 * hour - 1);
    expect(sockets).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(sockets).toHaveLength(2);
  });

  it("is told of at once when it's reached after a rest", () => {
    connection.rest();
    connection.open();

    latest().events.closed(syncCloseCodes.limitReached);

    expect(connection.state).toBe("limited");
  });

  it("is still waited out when the connection is broken off meanwhile", () => {
    latest().events.closed(syncCloseCodes.limitReached);

    connection.breakOff();
    vi.advanceTimersByTime(3 * hour - 1);

    expect(connection.state).toBe("limited");
    expect(sockets).toHaveLength(1);
  });

  it("is tried again in minutes when it hasn't lifted just after midnight", () => {
    vi.setSystemTime(evening + 3 * hour + minute);
    latest().events.closed(syncCloseCodes.limitReached);

    vi.advanceTimersByTime(5 * minute);

    expect(sockets).toHaveLength(2);
  });
});
