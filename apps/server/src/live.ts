import { create, type MessageInitShape, toBinary } from "@bufbuild/protobuf";
import { lockSilence, pointsPerSecond, textBlockLimit } from "@foyer/shared";
import { HouseholdMessageSchema } from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { utcDay } from "./days";

/** How long a device can stay on a page without the household hearing from it, by a message or
 *  the "ping" devices send every 30 seconds. */
export const silenceLimit = 60_000;

/** How many positions and typings devices can send in a day, by midnight UTC, before the live lane
 *  stops passing them on: a third of the free plan's 100,000 daily requests, which each message a
 *  device sends counts against. */
export const dailyPointLimit = Math.floor(100_000 / 3);

/** How many of a connection's positions and typings the household counts in memory before it adds
 *  them to the day's stored count. It also adds them when the connection closes. */
export const unsavedPointLimit = 100;

/** What the live lane keeps with a connection, which survives the household sleeping. */
export type LiveConnection = {
  /** When the device last sent something on the live lane. */
  heardAt: number;
  /** The page the device is on, and where it last pointed there and when. */
  page: { id: string; position: { x: number; y: number } | null; pointedAt: number } | null;
  /** The space whose list the device is in, missing on connections opened before lists were on the
   *  live lane. */
  list?: { spaceId: string } | null;
  /** How many positions the device can send at once, filled back up at `pointsPerSecond`. */
  allowance: number;
  allowanceAt: number;
  /** How many typings the device can send at once, filled back up at `pointsPerSecond`, missing
   *  on connections opened before there was typing. */
  typingAllowance?: number;
  typingAllowanceAt?: number;
  /** The day, by UTC, of the positions and typings the device sent that aren't in the stored count
   *  yet. */
  day: string;
  unsavedPoints: number;
  /** The line the device's person is writing in, missing on connections opened before there were
   *  locks. */
  writing?: Writing | null;
};

/** Where a line is, and where a device can be: on a page, or in a space's list. */
export type LivePlace = { kind: "page" | "list"; id: string };

type Writing = { lineId: string; place?: LivePlace; until: number };

type Attachment = { memberId: string; live?: LiveConnection };

type Device = { socket: WebSocket; attachment: Attachment; live: LiveConnection };

type HouseholdMessageInit = MessageInitShape<typeof HouseholdMessageSchema>["message"];

/** The live lane of a connection that has just opened. */
export function newLiveConnection(now: number): LiveConnection {
  return {
    heardAt: now,
    page: null,
    allowance: pointsPerSecond,
    allowanceAt: now,
    list: null,
    typingAllowance: pointsPerSecond,
    typingAllowanceAt: now,
    day: utcDay(now),
    unsavedPoints: 0,
    writing: null,
  };
}

/** Keeps track of which page and which space's list each connected device is in, where it points,
 *  which line it locks and what it types there, and tells the devices there about each other. A
 *  member's last position outlives its device while another of theirs is on the page. Only the day's
 *  count of positions and typings is stored. */
export class LiveLane {
  readonly #ctx: DurableObjectState;
  readonly #canSee: (memberId: string, place: LivePlace) => boolean;
  readonly #placeOfLine: (lineId: string) => LivePlace | null;
  readonly #wake: (at: number) => void;
  #stored: { day: string; points: number } | null = null;

  /** `canSee` says whether a member sees a page or a space, `placeOfLine` finds where a line is: a
   *  text block on its page, or a list line or a task in its space's list, and `wake` asks for the
   *  household's alarm, which runs `checkForSilence` and `checkLocks`, at a time. */
  constructor(
    ctx: DurableObjectState,
    canSee: (memberId: string, place: LivePlace) => boolean,
    placeOfLine: (lineId: string) => LivePlace | null,
    wake: (at: number) => void,
  ) {
    this.#ctx = ctx;
    this.#canSee = canSee;
    this.#placeOfLine = placeOfLine;
    this.#wake = wake;
  }

  /** Puts a device on a page and in a space's list, either empty for none, leaving out one its
   *  member can't see, and tells the devices where it was and where it is who is there. A page it
   *  stays on keeps where it pointed, and a line its person writes in stays theirs while it's still
   *  where the device is. One entering while the day's limit is reached is told so, and one entering
   *  where someone writes, who. */
  enter(socket: WebSocket, pageId: string, listSpaceId = ""): void {
    const now = Date.now();
    const device = this.#device(socket);
    if (!device) return;
    const { memberId } = device.attachment;
    const writing = this.#writingOf(device, now);
    const was = placesOf(device.live);
    const sees = (kind: LivePlace["kind"], id: string) =>
      id !== "" && this.#canSee(memberId, { kind, id }) ? id : null;
    const page = sees("page", pageId);
    const list = sees("list", listSpaceId);
    if (device.live.page && device.live.page.id !== page) {
      this.#handOver(device, now);
      device.live.page = null;
    }
    if (page !== null && !device.live.page) {
      device.live.page = { id: page, position: null, pointedAt: 0 };
    }
    device.live.list = list === null ? null : { spaceId: list };
    device.live.heardAt = now;
    const stopped = writing && !isAt(device.live, writing.place) ? writing.place : null;
    if (stopped) device.live.writing = null;
    this.#keep(device);

    const places = placesOf(device.live);
    for (const place of was) if (!places.some(samePlace(place))) this.#announce(place, now);
    if (stopped) this.#announceLocks(stopped, now);
    for (const place of places) {
      if (was.some(samePlace(place))) this.#tellHere(device, place, now);
      else this.#announce(place, now);
      if (this.#locksShownTo(device, place, now).length > 0) this.#tellLocks(device, place, now);
    }
    if (places.length === 0) return;
    if (this.pointsToday(now) >= dailyPointLimit) send(socket, { case: "liveLimit", value: {} });
    this.#scheduleSilenceCheck(now);
    this.#scheduleLockCheck(now);
  }

  /** Takes a device off its page and out of its list, and tells the others there, as it does those
   *  who see the line its person was writing in. */
  leave(socket: WebSocket): void {
    const now = Date.now();
    const device = this.#device(socket);
    if (!device) return;
    const was = placesOf(device.live);
    const writing = this.#writingOf(device, now);
    this.#handOver(device, now);
    device.live.page = null;
    device.live.list = null;
    device.live.writing = null;
    device.live.heardAt = now;
    this.#keep(device);
    for (const place of was) this.#announce(place, now);
    if (writing) this.#announceLocks(writing.place, now);
  }

  /** Lets a device's person write in a line on its page or in its list until `lockSilence` after
   *  it last locks, types in or saves it, and tells the others who see it. Another device of the
   *  same member takes the lock over; anyone else's takes nothing, and is told who holds the line. */
  lock(socket: WebSocket, lineId: string): void {
    const now = Date.now();
    const device = this.#device(socket);
    if (!device) return;
    device.live.heardAt = now;
    this.#keep(device);
    const place = this.#placeOfLine(lineId);
    if (place && isAt(device.live, place)) this.#take(device, lineId, place, now);
  }

  /** Ends a device's lock on the line its person was writing in, and tells the others who see it. */
  unlock(socket: WebSocket, lineId: string): void {
    const now = Date.now();
    const device = this.#device(socket);
    if (!device) return;
    device.live.heardAt = now;
    const writing = this.#writingOf(device, now);
    if (device.live.writing?.lineId === lineId) device.live.writing = null;
    this.#keep(device);
    if (writing?.lineId === lineId) this.#announceLocks(writing.place, now);
  }

  /** Keeps a device's lock on the line its person is writing in for another `lockSilence`, when
   *  the device saves that line. */
  saved(socket: WebSocket, lineIds: readonly string[]): void {
    const now = Date.now();
    const device = this.#device(socket);
    const writing = device && this.#writingOf(device, now);
    if (!device || !writing || !lineIds.includes(writing.lineId)) return;
    device.live.writing = { ...writing, until: now + lockSilence };
    this.#keep(device);
  }

  /** The member writing in a line, or null when nobody is. */
  writerOf(lineId: string): string | null {
    return this.#holdersOf(lineId, Date.now())[0]?.attachment.memberId ?? null;
  }

  /** Ends the locks on lines nobody has typed in for `lockSilence`, and tells those who see them.
   *  Checks again later while someone else sees a line someone is writing in. */
  checkLocks(): void {
    const now = Date.now();
    const ended: LivePlace[] = [];
    for (const device of this.#devices()) {
      const writing = device.live.writing;
      if (!writing || writing.until > now) continue;
      device.live.writing = null;
      this.#keep(device);
      if (writing.place && !ended.some(samePlace(writing.place))) ended.push(writing.place);
    }
    for (const place of ended) this.#announceLocks(place, now);
    this.#scheduleLockCheck(now);
  }

  /** Passes where a device points on its page on to the other members' devices there, unless it
   *  comes faster than `pointsPerSecond` or the day's limit is reached, which every device is told
   *  of. Every position counts towards the limit. */
  point(socket: WebSocket, x: number, y: number): void {
    const now = Date.now();
    const device = this.#device(socket);
    if (!device) return;
    const { live } = device;
    this.#count(device, now);
    const refilled = ((now - live.allowanceAt) * pointsPerSecond) / 1000;
    live.allowance = Math.min(pointsPerSecond, live.allowance + Math.max(0, refilled));
    live.allowanceAt = now;

    const page = Number.isFinite(x) && Number.isFinite(y) ? live.page : null;
    if (page) {
      page.position = { x, y };
      page.pointedAt = now;
    }
    const allowed = page !== null && live.allowance >= 1;
    if (allowed) live.allowance -= 1;
    this.#keep(device);

    const used = this.pointsToday(now);
    if (used > dailyPointLimit) {
      send(socket, { case: "liveLimit", value: {} });
      return;
    }
    if (page && allowed) {
      const memberId = device.attachment.memberId;
      for (const other of this.#at({ kind: "page", id: page.id }, now)) {
        if (other.attachment.memberId === memberId) continue;
        send(other.socket, { case: "pointed", value: { memberId, x, y } });
      }
    }
    if (used === dailyPointLimit) this.#tellLimit();
  }

  /** Takes or renews a device's lock on a line on its page or in its list, as `lock` does, and
   *  passes what its person typed there on to the other members' devices that see the line, unless
   *  someone else holds it, it comes faster than `pointsPerSecond`, the text is too long or the day's
   *  limit is reached, which every device is told of. Every typing counts towards the limit. */
  typing(socket: WebSocket, lineId: string, text: string, caret: number): void {
    const now = Date.now();
    const device = this.#device(socket);
    if (!device) return;
    const { live } = device;
    this.#count(device, now);
    this.#keep(device);
    const place = this.#placeOfLine(lineId);
    const holds = place !== null && isAt(live, place) && this.#take(device, lineId, place, now);
    const at = live.typingAllowanceAt ?? now;
    const refilled = ((now - at) * pointsPerSecond) / 1000;
    const allowance = Math.min(
      pointsPerSecond,
      (live.typingAllowance ?? pointsPerSecond) + Math.max(0, refilled),
    );
    const allowed = holds && allowance >= 1 && !longerThan(text, textBlockLimit);
    live.typingAllowance = allowed ? allowance - 1 : allowance;
    live.typingAllowanceAt = now;
    this.#keep(device);

    const used = this.pointsToday(now);
    if (used > dailyPointLimit) {
      send(socket, { case: "liveLimit", value: {} });
      return;
    }
    if (place && allowed) {
      const memberId = device.attachment.memberId;
      for (const other of this.#at(place, now)) {
        if (other.attachment.memberId === memberId) continue;
        send(other.socket, { case: "typed", value: { memberId, lineId, text, caret } });
      }
    }
    if (used === dailyPointLimit) this.#tellLimit();
  }

  /** Takes a device whose connection is closing off its page and out of its list, tells the others
   *  there, and stores the positions and typings it sent today in the day's count. */
  closed(socket: WebSocket): void {
    const now = Date.now();
    const attachment = socket.deserializeAttachment() as Attachment | null;
    if (!attachment?.live) return;
    const device = { socket, attachment, live: attachment.live };
    const was = placesOf(device.live);
    const writing = this.#writingOf(device, now);
    this.#handOver(device, now);
    this.#savePoints(device.live, now);
    device.live.page = null;
    device.live.list = null;
    device.live.writing = null;
    this.#keep(device);
    for (const place of was) this.#announce(place, now);
    if (writing) this.#announceLocks(writing.place, now);
  }

  /** Takes every device off a page or out of a list its member can no longer see, such as the page
   *  of a task that moved out of their sight or was deleted, and ends a lock on a line that's gone
   *  or left where it was, and tells the others there. The device isn't told, as when it enters a
   *  page it can't see. */
  checkSight(): void {
    const now = Date.now();
    const left: LivePlace[] = [];
    const stopped: LivePlace[] = [];
    const add = (places: LivePlace[], place: LivePlace) => {
      if (!places.some(samePlace(place))) places.push(place);
    };
    for (const device of this.#devices()) {
      const { memberId } = device.attachment;
      const writing = this.#writingOf(device, now);
      let changed = false;
      for (const place of placesOf(device.live)) {
        if (this.#canSee(memberId, place)) continue;
        if (place.kind === "page") device.live.page = null;
        else device.live.list = null;
        add(left, place);
        changed = true;
      }
      const lineAt = writing && this.#placeOfLine(writing.lineId);
      if (writing && (!isAt(device.live, writing.place) || !samePlace(writing.place)(lineAt))) {
        device.live.writing = null;
        add(stopped, writing.place);
        changed = true;
      }
      if (changed) this.#keep(device);
    }
    for (const place of left) this.#announce(place, now);
    for (const place of stopped) this.#announceLocks(place, now);
  }

  /** Takes every device the household hasn't heard from for `silenceLimit` off its page and out of
   *  its list, closes its connection, which the device opens again if it's still there, and tells
   *  the others there. Checks again later while someone shares a page or a list. */
  checkForSilence(): void {
    const now = Date.now();
    for (const device of this.#devices()) {
      if (placesOf(device.live).length === 0 || !this.#silent(device, now)) continue;
      this.closed(device.socket);
      try {
        device.socket.close(1000, "Not heard from for a minute.");
      } catch {}
    }
    this.#scheduleSilenceCheck(now);
  }

  #count({ live }: Device, now: number): void {
    const today = utcDay(now);
    if (live.day !== today) {
      live.day = today;
      live.unsavedPoints = 0;
    }
    live.unsavedPoints += 1;
    live.heardAt = now;
    if (live.unsavedPoints >= unsavedPointLimit) this.#savePoints(live, now);
  }

  #take(device: Device, lineId: string, place: LivePlace, now: number): boolean {
    const memberId = device.attachment.memberId;
    const holders = this.#holdersOf(lineId, now);
    if (holders.some((holder) => holder.attachment.memberId !== memberId)) {
      this.#tellLocks(device, place, now);
      return false;
    }
    const others = holders.filter((holder) => holder.socket !== device.socket);
    for (const holder of others) {
      holder.live.writing = null;
      this.#keep(holder);
    }
    const was = this.#writingOf(device, now);
    device.live.writing = { lineId, place, until: now + lockSilence };
    this.#keep(device);
    const changed: LivePlace[] = [];
    if (was && was.lineId !== lineId) changed.push(was.place);
    if (was?.lineId !== lineId && others.length === 0 && !changed.some(samePlace(place))) {
      changed.push(place);
    }
    for (const each of changed) this.#announceLocks(each, now);
    this.#scheduleLockCheck(now);
    return true;
  }

  #handOver(device: Device, now: number): void {
    const page = device.live.page;
    if (!page?.position) return;
    const memberId = device.attachment.memberId;
    const others = this.#at({ kind: "page", id: page.id }, now).filter(
      (other) => other.socket !== device.socket && other.attachment.memberId === memberId,
    );
    const pointedSince = others.some(
      ({ live }) => live.page?.position && live.page.pointedAt >= page.pointedAt,
    );
    const [heir] = others;
    if (!heir?.live.page || pointedSince) return;
    heir.live.page = { ...heir.live.page, position: page.position, pointedAt: page.pointedAt };
    this.#keep(heir);
  }

  #announce(place: LivePlace, now: number): void {
    const there = this.#at(place, now);
    const limited = this.pointsToday(now) >= dailyPointLimit;
    for (const device of there) this.#hereFor(device, place, there, limited);
  }

  #tellHere(device: Device, place: LivePlace, now: number): void {
    const limited = this.pointsToday(now) >= dailyPointLimit;
    this.#hereFor(device, place, this.#at(place, now), limited);
  }

  #hereFor(device: Device, place: LivePlace, there: Device[], limited: boolean): void {
    const pointedAt = ({ live }: Device) => (live.page?.position ? live.page.pointedAt : -1);
    const latest = new Map<string, Device>();
    for (const other of there) {
      const memberId = other.attachment.memberId;
      const known = latest.get(memberId);
      if (memberId === device.attachment.memberId) continue;
      if (!known || pointedAt(other) > pointedAt(known)) latest.set(memberId, other);
    }
    const members = [...latest]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([memberId, other]) => {
        const position = limited || place.kind === "list" ? null : other.live.page?.position;
        return position ? { memberId, position } : { memberId };
      });
    send(device.socket, { case: "here", value: { ...placeFields(place), members } });
  }

  #tellLimit(): void {
    for (const each of this.#devices()) send(each.socket, { case: "liveLimit", value: {} });
  }

  #announceLocks(place: LivePlace, now: number): void {
    for (const device of this.#at(place, now)) this.#tellLocks(device, place, now);
  }

  #tellLocks(device: Device, place: LivePlace, now: number): void {
    if (!isAt(device.live, place)) return;
    send(device.socket, {
      case: "locks",
      value: { ...placeFields(place), lines: this.#locksShownTo(device, place, now) },
    });
  }

  #locksShownTo(
    device: Device,
    place: LivePlace,
    now: number,
  ): { lineId: string; memberId: string }[] {
    if (!isAt(device.live, place)) return [];
    return this.#devices()
      .flatMap((other) => {
        const writing = this.#writingOf(other, now);
        const { memberId } = other.attachment;
        if (!writing || memberId === device.attachment.memberId) return [];
        return samePlace(place)(writing.place) ? [{ lineId: writing.lineId, memberId }] : [];
      })
      .sort((a, b) => a.lineId.localeCompare(b.lineId));
  }

  #holdersOf(lineId: string, now: number): Device[] {
    return this.#devices().filter((device) => this.#writingOf(device, now)?.lineId === lineId);
  }

  #writingOf(device: Device, now: number): Required<Writing> | null {
    const writing = device.live.writing;
    if (!writing?.place || writing.until <= now || this.#silent(device, now)) return null;
    if (!isAt(device.live, writing.place)) return null;
    return { lineId: writing.lineId, place: writing.place, until: writing.until };
  }

  #scheduleLockCheck(now: number): void {
    const devices = this.#devices();
    const deadlines = devices.flatMap((holder) => {
      const writing = this.#writingOf(holder, now);
      if (!writing) return [];
      const seen = devices.some(
        ({ attachment, live }) =>
          attachment.memberId !== holder.attachment.memberId && isAt(live, writing.place),
      );
      return seen ? [writing.until] : [];
    });
    if (deadlines.length > 0) this.#wake(Math.max(now, Math.min(...deadlines)));
  }

  #scheduleSilenceCheck(now: number): void {
    const membersAt = new Map<string, Set<string>>();
    const devices = this.#devices();
    for (const { attachment, live } of devices) {
      for (const place of placesOf(live)) {
        const key = keyOf(place);
        membersAt.set(key, (membersAt.get(key) ?? new Set()).add(attachment.memberId));
      }
    }
    const deadlines = devices
      .filter(({ live }) =>
        placesOf(live).some((place) => (membersAt.get(keyOf(place))?.size ?? 0) > 1),
      )
      .map((device) => this.#lastHeard(device) + silenceLimit);
    if (deadlines.length === 0) return;
    this.#wake(Math.max(now, Math.min(...deadlines)));
  }

  #at(place: LivePlace, now: number): Device[] {
    return this.#devices().filter(
      (device) => isAt(device.live, place) && !this.#silent(device, now),
    );
  }

  #silent(device: Device, now: number): boolean {
    return now - this.#lastHeard(device) >= silenceLimit;
  }

  #lastHeard({ socket, live }: Device): number {
    const pinged = this.#ctx.getWebSocketAutoResponseTimestamp(socket)?.getTime() ?? 0;
    return Math.max(live.heardAt, pinged);
  }

  #devices(): Device[] {
    return this.#ctx.getWebSockets().flatMap((socket) => {
      if (socket.readyState !== WebSocket.OPEN) return [];
      const device = this.#device(socket);
      return device ? [device] : [];
    });
  }

  #device(socket: WebSocket): Device | null {
    const attachment = socket.deserializeAttachment() as Attachment | null;
    return attachment?.live ? { socket, attachment, live: attachment.live } : null;
  }

  #keep({ socket, attachment, live }: Device): void {
    socket.serializeAttachment({ ...attachment, live });
  }

  /** How many positions and typings devices sent today, by UTC, which count towards the day's
   *  limit. */
  pointsToday(now: number): number {
    const today = utcDay(now);
    const unsaved = this.#devices()
      .filter(({ live }) => live.day === today)
      .reduce((sum, { live }) => sum + live.unsavedPoints, 0);
    return this.#storedPoints(today) + unsaved;
  }

  #storedPoints(day: string): number {
    if (this.#stored?.day !== day) {
      const [row] = this.#ctx.storage.sql
        .exec<{ points: number }>("SELECT points FROM live_points WHERE day = ?", day)
        .toArray();
      this.#stored = { day, points: row?.points ?? 0 };
    }
    return this.#stored.points;
  }

  #savePoints(live: LiveConnection, now: number): void {
    const today = utcDay(now);
    if (live.unsavedPoints > 0 && live.day === today) {
      const stored = this.#storedPoints(today);
      const { sql } = this.#ctx.storage;
      sql.exec(
        `INSERT INTO live_points (day, points) VALUES (?, ?)
         ON CONFLICT (day) DO UPDATE SET points = points + excluded.points`,
        today,
        live.unsavedPoints,
      );
      sql.exec("DELETE FROM live_points WHERE day < ?", today);
      this.#stored = { day: today, points: stored + live.unsavedPoints };
    }
    live.day = today;
    live.unsavedPoints = 0;
  }
}

function placesOf(live: LiveConnection): LivePlace[] {
  const places: LivePlace[] = [];
  if (live.page) places.push({ kind: "page", id: live.page.id });
  if (live.list) places.push({ kind: "list", id: live.list.spaceId });
  return places;
}

function isAt(live: LiveConnection, place: LivePlace): boolean {
  return place.kind === "page" ? live.page?.id === place.id : live.list?.spaceId === place.id;
}

function samePlace(place: LivePlace): (other: LivePlace | null | undefined) => boolean {
  return (other) => other?.kind === place.kind && other.id === place.id;
}

function keyOf(place: LivePlace): string {
  return `${place.kind} ${place.id}`;
}

function placeFields(place: LivePlace): { pageId: string; listSpaceId: string } {
  return place.kind === "page"
    ? { pageId: place.id, listSpaceId: "" }
    : { pageId: "", listSpaceId: place.id };
}

function longerThan(text: string, limit: number): boolean {
  if (text.length <= limit) return false;
  let count = 0;
  for (const _ of text) if (++count > limit) return true;
  return false;
}

function send(socket: WebSocket, message: HouseholdMessageInit): void {
  try {
    socket.send(toBinary(HouseholdMessageSchema, create(HouseholdMessageSchema, { message })));
  } catch {}
}
