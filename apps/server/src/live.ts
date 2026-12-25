import { create, type MessageInitShape, toBinary } from "@bufbuild/protobuf";
import { holdLifetime, syncCloseCodes, textLimit } from "@foyer/shared";
import {
  type HouseholdMessage,
  HouseholdMessageSchema,
  type Typing,
} from "@foyer/shared/gen/foyer/documents/v1/sync_pb";
import { first } from "./act";
import { isDailyLimit } from "./limits";
import { type Audience, sees, storedItem, storedLine } from "./things";

/** How many live updates devices can send in a day, by midnight UTC, before the words people type
 *  stop showing until they're saved: a third of the free plan's 100,000 daily requests, which each
 *  message a device sends counts against. */
export const dailyLiveLimit = Math.floor(100_000 / 3);

/** How many of a connection's live updates the household counts in memory before it adds them to the
 *  day's stored count. It also adds them when the connection closes. */
export const uncountedLimit = 100;

/** Who a connection is from: a member's session, on a device told apart by the id it made as its app
 *  opened. */
export type ConnectedDevice = { memberId: string; sessionId: string; deviceId: string };

type Connection = ConnectedDevice & {
  openedAt: number;
  writing: { lineId: string; until: number } | null;
  company: { others: boolean; own: boolean } | null;
  uncounted: { day: string; updates: number };
};

type Device = { socket: WebSocket; connection: Connection };

type MessageValue = NonNullable<MessageInitShape<typeof HouseholdMessageSchema>["message"]>;

/** Knows which devices are connected and which line each one's person is writing in, and shows each
 *  the others' lines and what's typed there, for the spaces its member sees. All of it goes with the
 *  connections. Only the day's count of live updates is stored. */
export class Live {
  readonly #ctx: DurableObjectState;

  constructor(ctx: DurableObjectState) {
    this.#ctx = ctx;
  }

  /** Takes in a new connection, which goes on holding the line an older one of its device held. */
  open(socket: WebSocket, from: ConnectedDevice, now: number): void {
    const older = this.#devices().find(({ connection }) => connection.deviceId === from.deviceId);
    const writing = older?.connection.writing ?? null;
    this.#ctx.acceptWebSocket(socket);
    const uncounted = { day: utcDay(now), updates: 0 };
    socket.serializeAttachment({
      ...from,
      openedAt: now,
      writing,
      company: null,
      uncounted,
    } satisfies Connection);
  }

  /** Closes a welcomed device's older connections, and tells it who writes where, and every device
   *  whose company it changed. */
  welcomed(socket: WebSocket, now: number): void {
    const device = this.#device(socket);
    if (!device) return;
    const { deviceId } = device.connection;
    for (const other of this.#devices()) {
      if (other.socket === socket || other.connection.deviceId !== deviceId) continue;
      this.#end(other, syncCloseCodes.replaced, "Connected again.", now);
    }
    this.#tellCompany();
    this.#tellHolds(device, now);
    if (this.updatesToday(now) >= dailyLiveLimit) send(socket, { case: "liveLimit", value: {} });
  }

  /** Who a connection is from and when it opened, or null once it's closed. */
  from(socket: WebSocket): (ConnectedDevice & { openedAt: number }) | null {
    return this.#device(socket)?.connection ?? null;
  }

  /** The connections of each member who's connected. */
  connected(): Map<string, WebSocket[]> {
    const connected = new Map<string, WebSocket[]>();
    for (const { socket, connection } of this.#devices()) {
      const { memberId } = connection;
      connected.set(memberId, [...(connected.get(memberId) ?? []), socket]);
    }
    return connected;
  }

  /** Holds a line for a device's person, unless another device does, and tells everyone who sees it,
   *  this device included. */
  hold(socket: WebSocket, lineId: string, now: number): void {
    const device = this.#device(socket);
    if (!device) return;
    const heldBefore = heldBy(device.connection, now);
    this.#count(device, now);
    if (this.#take(device, lineId, now) || heldBefore) this.#tellAllHolds(now);
    else this.#tellHolds(device, now);
  }

  /** Holds a line as `hold` does, and shows what's typed there to the other devices whose members see
   *  it, until the day's limit, which each device is told of once it's reached. */
  typing(socket: WebSocket, { lineId, text, caret }: Typing, now: number): void {
    const device = this.#device(socket);
    if (!device) return;
    const heldBefore = heldBy(device.connection, now);
    this.#count(device, now);
    const line = this.#take(device, lineId, now);
    if (heldBefore !== (line && lineId)) this.#tellAllHolds(now);
    else if (!line) this.#tellHolds(device, now);
    if (!line) return;

    const used = this.updatesToday(now);
    if (used >= dailyLiveLimit) {
      const reachedNow = used === dailyLiveLimit;
      for (const { socket: told } of reachedNow ? this.#devices() : [device]) {
        send(told, { case: "liveLimit", value: {} });
      }
      return;
    }
    if (Array.from(text).length > textLimit) return;
    const { memberId } = device.connection;
    for (const other of this.#devices()) {
      if (other.socket === socket || !sees(other.connection.memberId, line)) continue;
      send(other.socket, { case: "typed", value: { lineId, memberId, text, caret } });
    }
  }

  /** Lets go of the line a device's person was writing in. */
  letGo(socket: WebSocket, now: number): void {
    const device = this.#device(socket);
    if (!device?.connection.writing) return;
    this.#keep(device, { writing: null });
    this.#tellAllHolds(now);
  }

  /** Notes that changes arrived, from a device or from none: they hold the line its person writes in
   *  for longer if they're to it, and what each member sees of others' lines can have changed. */
  changed(socket: WebSocket | null, ids: readonly string[], now: number): void {
    const device = socket && this.#device(socket);
    const writing = device && heldBy(device.connection, now);
    if (device && writing && ids.includes(writing)) {
      this.#keep(device, { writing: { lineId: writing, until: now + holdLifetime } });
    }
    if (this.heldElsewhere(null, now).size > 0) this.#tellAllHolds(now);
  }

  /** The ids of the lines held by any device but this one, or by any at all for null. */
  heldElsewhere(socket: WebSocket | null, now: number): Set<string> {
    const held = this.#devices()
      .filter((device) => device.socket !== socket)
      .map(({ connection }) => heldBy(connection, now));
    return new Set(held.filter((lineId) => lineId !== null));
  }

  /** Who is writing in each of the lines held by any device: their ids, by the line's. */
  writers(now: number): Map<string, string> {
    return new Map(
      this.#devices().flatMap(({ connection }) => {
        const lineId = heldBy(connection, now);
        return lineId === null ? [] : [[lineId, connection.memberId]];
      }),
    );
  }

  /** Closes a connection for a reason the device is told by its code. */
  close(socket: WebSocket, code: number, reason: string, now: number): void {
    const device = this.#device(socket);
    if (device) this.#end(device, code, reason, now);
  }

  /** Closes the connections of a session that ended. */
  endSession(sessionId: string, now: number): void {
    for (const device of this.#devices()) {
      if (device.connection.sessionId !== sessionId) continue;
      this.#end(device, syncCloseCodes.signedOut, "Nobody is signed in.", now);
    }
  }

  /** Closes a member's connections. */
  closeAllOf(memberId: string, code: number, reason: string, now: number): void {
    for (const device of this.#devices()) {
      if (device.connection.memberId === memberId) this.#end(device, code, reason, now);
    }
  }

  /** Closes every connection. */
  closeAll(code: number, reason: string, now: number): void {
    for (const { socket } of this.#devices()) this.close(socket, code, reason, now);
  }

  /** Takes note that a connection closed or broke. */
  closed(socket: WebSocket, now: number): void {
    const connection = socket.deserializeAttachment() as Connection | null;
    if (!connection) return;
    this.#store(connection, now);
    socket.serializeAttachment(null);
    this.#tellCompany();
    if (heldBy(connection, now)) this.#tellAllHolds(now);
  }

  /** How many live updates devices have sent today, by UTC, which count towards `dailyLiveLimit`. */
  updatesToday(now: number): number {
    const day = utcDay(now);
    const stored = first<{ updates: number }>(
      this.#ctx.storage.sql,
      "SELECT updates FROM live_updates WHERE day = ?",
      day,
    );
    return this.#devices()
      .filter(({ connection }) => connection.uncounted.day === day)
      .reduce((sum, { connection }) => sum + connection.uncounted.updates, stored?.updates ?? 0);
  }

  #take(device: Device, lineId: string, now: number): Audience | null {
    const { sql } = this.#ctx.storage;
    const line = storedLine(sql, lineId) ?? storedItem(sql, lineId);
    const canWrite =
      line?.deleted_at === null &&
      line.archived === 0 &&
      sees(device.connection.memberId, line) &&
      !this.heldElsewhere(device.socket, now).has(lineId);
    this.#keep(device, { writing: canWrite ? { lineId, until: now + holdLifetime } : null });
    return canWrite ? line : null;
  }

  #tellAllHolds(now: number): void {
    for (const device of this.#devices()) this.#tellHolds(device, now);
  }

  #tellHolds({ socket, connection }: Device, now: number): void {
    const { sql } = this.#ctx.storage;
    const lines = this.#devices().flatMap((other) => {
      const lineId = other.socket === socket ? null : heldBy(other.connection, now);
      const line = lineId && (storedLine(sql, lineId) ?? storedItem(sql, lineId));
      if (!lineId || !line || line.deleted_at !== null || !sees(connection.memberId, line)) {
        return [];
      }
      const freeIn = (other.connection.writing?.until ?? now) - now;
      return [{ lineId, memberId: other.connection.memberId, freeIn }];
    });
    send(socket, { case: "holds", value: { lines } });
  }

  #tellCompany(): void {
    const devices = this.#devices();
    for (const device of devices) {
      const { memberId, company: told } = device.connection;
      const rest = devices.filter(({ socket }) => socket !== device.socket);
      const own = rest.some(({ connection }) => connection.memberId === memberId);
      const others = rest.some(({ connection }) => connection.memberId !== memberId);
      if (told?.own === own && told.others === others) continue;
      this.#keep(device, { company: { others, own } });
      send(device.socket, { case: "company", value: { others, own } });
    }
  }

  #end({ socket, connection }: Device, code: number, reason: string, now: number): void {
    this.#store(connection, now);
    socket.serializeAttachment(null);
    try {
      socket.close(code, reason);
    } catch {}
    this.#tellCompany();
    if (heldBy(connection, now)) this.#tellAllHolds(now);
  }

  #count(device: Device, now: number): void {
    const day = utcDay(now);
    const { uncounted } = device.connection;
    const updates = uncounted.day === day ? uncounted.updates + 1 : 1;
    this.#keep(device, { uncounted: { day, updates } });
    if (updates < uncountedLimit || !this.#store(device.connection, now)) return;
    this.#keep(device, { uncounted: { day, updates: 0 } });
  }

  #store({ uncounted: { day, updates } }: Connection, now: number): boolean {
    if (updates === 0 || day !== utcDay(now)) return false;
    const { sql } = this.#ctx.storage;
    try {
      sql.exec("DELETE FROM live_updates WHERE day < ?", day);
      sql.exec(
        `INSERT INTO live_updates (day, updates) VALUES (?, ?)
         ON CONFLICT (day) DO UPDATE SET updates = updates + excluded.updates`,
        day,
        updates,
      );
      return true;
    } catch (error) {
      if (isDailyLimit(error)) return false;
      throw error;
    }
  }

  #keep(device: Device, values: Partial<Connection>): void {
    device.connection = { ...device.connection, ...values };
    device.socket.serializeAttachment(device.connection);
  }

  #devices(): Device[] {
    return this.#ctx.getWebSockets().flatMap((socket) => this.#device(socket) ?? []);
  }

  #device(socket: WebSocket): Device | null {
    if (socket.readyState !== WebSocket.OPEN) return null;
    const connection = socket.deserializeAttachment() as Connection | null;
    return connection && { socket, connection };
  }
}

/** Sends a message on a connection, unless it has closed. */
export function send(socket: WebSocket, message: HouseholdMessage["message"] | MessageValue): void {
  try {
    socket.send(toBinary(HouseholdMessageSchema, create(HouseholdMessageSchema, { message })));
  } catch {}
}

function heldBy({ writing }: Connection, now: number): string | null {
  return writing && writing.until > now ? writing.lineId : null;
}

function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}
