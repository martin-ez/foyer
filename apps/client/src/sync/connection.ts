import { create, fromBinary, type MessageInitShape, toBinary } from "@bufbuild/protobuf";
import { limitsLiftAt, syncCloseCodes } from "@foyer/shared";
import {
  DeviceMessageSchema,
  type HouseholdMessage,
  HouseholdMessageSchema,
} from "@foyer/shared/gen/foyer/documents/v1/sync_pb";

/** What a WebSocket tells: that it opened, a message, and that it closed or never opened, with its
 *  close code. */
export type SocketEvents = {
  opened(): void;
  received(data: string | Uint8Array): void;
  closed(code: number): void;
};

/** A WebSocket to the household. */
export type Socket = { send(data: string | Uint8Array): void; close(): void };

/** Opens a WebSocket to the household as the member signed in, for the device with an id. */
export type OpenSocket = (deviceId: string, events: SocketEvents) => Socket;

/** Where a connection to the household is: being opened for the first time or after a rest, open,
 *  lost and being tried again, waiting for the free plan's daily limits to start again, or ended,
 *  since nobody is signed in or someone else is. */
export type ConnectionState = "opening" | "open" | "lost" | "limited" | "ended";

/** A message from the household. */
export type Received = HouseholdMessage["message"];

/** A message to the household. */
export type Sent = NonNullable<MessageInitShape<typeof DeviceMessageSchema>["message"]>;

const second = 1000;
const minute = 60 * second;
const waits = [1, 2, 4, 8, 16].map((seconds) => seconds * second);
const longestWait = 30 * second;
const pingEvery = 30 * second;
const longestSilence = 75 * second;
const longestOpening = 15 * second;
const usualOpening = 3 * second;

/** Keeps a connection to the household open: opens it again whenever it's lost, waiting longer each
 *  time up to half a minute, and once a daily limit has passed. */
export class Connection {
  state: ConnectionState = "opening";
  readonly #deviceId: string;
  readonly #openSocket: OpenSocket;
  readonly #on: { received(message: Received): void; changed(state: ConnectionState): void };
  #socket: { send: Socket["send"]; abandon(): void } | null = null;
  #failures = 0;
  #hasRested = false;
  #heardAt = 0;
  #timers: ReturnType<typeof setTimeout>[] = [];

  constructor(
    deviceId: string,
    openSocket: OpenSocket,
    on: { received(message: Received): void; changed(state: ConnectionState): void },
  ) {
    this.#deviceId = deviceId;
    this.#openSocket = openSocket;
    this.#on = on;
  }

  /** Opens the connection now, unless it's open, being opened or ended, without waiting for the
   *  next try. */
  open(): void {
    if (this.#socket || this.state === "ended") return;
    this.#clearTimers();
    this.#heardAt = Date.now();
    let current = true;
    const socket = this.#openSocket(this.#deviceId, {
      opened: () => {
        if (current) this.#heardAt = Date.now();
      },
      received: (data) => {
        if (!current) return;
        this.#heardAt = Date.now();
        if (typeof data !== "string") this.#received(data);
      },
      closed: (code) => {
        if (!current) return;
        current = false;
        this.#lost(code);
      },
    });
    this.#socket = {
      send: (data) => socket.send(data),
      abandon: () => {
        current = false;
        socket.close();
      },
    };
    this.#timers.push(setTimeout(() => this.breakOff(), longestOpening));
  }

  /** Tries to connect afresh, unless it's open or ended: in place of a try that takes longer than it
   *  should, and with short waits again. */
  tryNow(): void {
    if (this.state === "open") return;
    if (Date.now() - this.#heardAt >= usualOpening) this.#abandon();
    this.#failures = 0;
    this.open();
  }

  /** Sends a message, or gives false while there's no connection. */
  send(message: Sent): boolean {
    if (this.state !== "open" || !this.#socket) return false;
    this.#socket.send(toBinary(DeviceMessageSchema, create(DeviceMessageSchema, { message })));
    return true;
  }

  /** Gives up the connection that's open or being opened as lost, without waiting for the socket to
   *  close, and tries again as after any other loss. */
  breakOff(): void {
    if (!this.#socket) return;
    this.#hasRested = false;
    this.#abandon();
    this.#lost(0);
  }

  /** Closes the connection until it's opened again, as while the app is out of sight. The first try
   *  after that can fail without counting as lost, as a device's network can take a moment to be
   *  back. */
  rest(): void {
    if (this.state === "ended") return;
    this.#abandon();
    this.#failures = 0;
    this.#hasRested = true;
    this.#become("opening");
  }

  /** Closes the connection for good. */
  end(): void {
    this.#abandon();
    this.#become("ended");
  }

  #received(data: Uint8Array): void {
    const { message } = fromBinary(HouseholdMessageSchema, data);
    if (message.case === "welcome") {
      this.#hasRested = false;
      this.#clearTimers();
      this.#ping();
      this.#become("open");
    }
    this.#on.received(message);
  }

  #abandon(): void {
    const socket = this.#socket;
    this.#socket = null;
    this.#clearTimers();
    socket?.abandon();
  }

  #lost(code: number): void {
    this.#socket = null;
    this.#clearTimers();
    if (code === syncCloseCodes.signedOut) {
      this.#become("ended");
      return;
    }
    const limited = code === syncCloseCodes.limitReached;
    const wait = limited ? untilLimitsLift(Date.now()) : (waits[this.#failures] ?? longestWait);
    const spread = Math.random() * (limited ? minute : wait / 4);
    const isForgiven = this.#hasRested && !limited;
    this.#hasRested = false;
    this.#failures += 1;
    this.#timers.push(setTimeout(() => this.open(), wait + spread));
    if (!isForgiven) this.#become(limited ? "limited" : "lost");
  }

  #ping(): void {
    this.#timers = [
      setTimeout(() => {
        if (Date.now() - this.#heardAt >= longestSilence) return this.breakOff();
        this.#failures = 0;
        this.#socket?.send("ping");
        this.#ping();
      }, pingEvery),
    ];
  }

  #become(state: ConnectionState): void {
    if (this.state === state) return;
    this.state = state;
    this.#on.changed(state);
  }

  #clearTimers(): void {
    for (const timer of this.#timers.splice(0)) clearTimeout(timer);
  }
}

function untilLimitsLift(now: number): number {
  const day = 24 * 60 * minute;
  const startedAt = limitsLiftAt(now) - day;
  return now - startedAt < 60 * minute ? 5 * minute : limitsLiftAt(now) - now;
}
