import { DurableObject } from "cloudflare:workers";
import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import { idsChangedBy, newId, type PictureFile, syncCloseCodes } from "@foyer/shared/documents";
import {
  type ChangeResult,
  type Push,
  type PushReply,
  PushReplySchema,
  PushSchema,
} from "@foyer/shared/gen/foyer/documents/v1/change_pb";
import { GoogleConnectionState } from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import {
  InkSchema,
  PullReplySchema,
  PullSchema,
} from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import {
  type DeviceMessage,
  DeviceMessageSchema,
} from "@foyer/shared/gen/foyer/documents/v1/sync_pb";
import { type AskedCopy, Backups, copyBuckets, holdsCopy } from "../backups";
import type { Captured, CaptureKey } from "../capture-keys";
import { drawingPicture, type ReportForMember, reportFor } from "../conversion/report";
import { Conversion, type Step } from "../conversion/run";
import { todaysStore } from "../conversion/todays-store";
import { beingRestored, CopyLoader, type LoadingCopy } from "../load-copy";
import { isLocalBackend } from "../local";
import { isOfflineLocally, takeOfflineLocally } from "../offline";
import { rollBackAtNextStart } from "../rollback";
import type { LiveSession, Member } from "../sessions";
import type { MovedGoogle, MovedSignIns } from "../switch/new-store";
import { type WrittenSince, writtenSince } from "../switch/written-since";
import { finds } from "./act";
import { captureTask } from "./capture";
import { applyChanges } from "./changes";
import type { AccessGiven, Connected } from "./google/access";
import { Google, type GoogleStanding } from "./google/google";
import type { Listing, OtherCalendarsProblem } from "./google/other-calendars";
import { inkOf, keepDrawing } from "./ink";
import { isDailyLimit } from "./limits";
import { Live, send } from "./live";
import { migrate, migrations } from "./migrations";
import {
  erasePictures,
  keepPicture,
  type PictureUpload,
  pictureFile,
  picturesSize,
  type Uploaded,
} from "./pictures";
import { erase } from "./places";
import { latestSeq, pullRows } from "./rows";
import { type Account, SignIns, type Switched } from "./sign-ins";
import { join, nextSeq, takeCurrency } from "./spaces";

const minute = 60 * 1000;
const day = 24 * 60 * minute;

const eraseAt = "erase-at";

const copiesFolder = "documents/";

/** How long a connection lasts before the device has to open another, which checks its session
 *  again. */
export const connectionLifetime = day;

/** The headers in which the Worker tells the store who opens a sync connection, from which session
 *  and device. The name is URI-encoded. */
export const connectionHeaders = {
  memberId: "Foyer-Member",
  memberName: "Foyer-Member-Name",
  sessionId: "Foyer-Session",
  deviceId: "Foyer-Device",
} as const;

/** The new app's store: the household's items, lines and spaces, with its own SQLite storage, which
 *  today's app never touches, and the connections of the devices that keep a copy of it. Its callers
 *  check who's signed in, and say which member it's for. */
export class Documents extends DurableObject<Env> {
  readonly #sql: SqlStorage;
  readonly #live: Live;
  readonly #conversion: Conversion;
  readonly #google: Google;
  readonly #signIns: SignIns;
  readonly #backups: Backups;
  readonly #loader: CopyLoader;

  constructor(ctx: DurableObjectState, bindings: Env) {
    super(ctx, bindings);
    const { copyTo, loadFrom } = copyBuckets(bindings);
    this.#backups = new Backups(ctx.storage, copyTo, { folder: copiesFolder, latestSeq });
    this.#loader = new CopyLoader(ctx.storage, loadFrom, {
      folder: copiesFolder,
      migrations: migrations.length,
      makeTables: (last) => migrate(ctx.storage, last),
      replacing: () => this.#live.closeAll(1012, beingRestored, Date.now()),
      filled: (seq) => this.#filledFromCopy(seq),
    });
    if (!this.#loader.isLoading) migrate(ctx.storage);
    this.#sql = ctx.storage.sql;
    this.#live = new Live(ctx);
    this.#signIns = new SignIns(ctx.storage, ctx.id.toString());
    this.#conversion = new Conversion(
      ctx.storage,
      () => todaysStore(bindings, ctx.id.name),
      () => {
        this.#live.closeAll(1012, "The household is being converted.", Date.now());
        this.#signIns.forgetSwitch();
      },
    );
    const todays = () => bindings.HOUSEHOLD.getByName(ctx.id.name ?? "");
    this.#google = new Google(ctx.storage, {
      heldLines: () => this.#live.heldElsewhere(null, Date.now()),
      isHere: (memberId) => this.#live.connected().has(memberId),
      sendChanges: (after) => this.#sendUpdates(after),
      whoLeft: async (memberIds) =>
        this.#signIns.areHere ? this.#signIns.whoLeft(memberIds) : todays().whoLeft(memberIds),
      todaysCalendars: () => todays().spaceCalendars(),
      todaysAppUses: async (memberId) =>
        !(this.#signIns.areHere && this.#google.isAllowed()) &&
        (await todays().usesGoogleOf(memberId)),
      holdsCopy: holdsCopy(bindings),
    });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  /** Adds a member, with a colour and their Inbox, or takes the new name of one who's here
   *  already. */
  join(member: { id: string; name: string }): void {
    this.#refuseWhilePartial();
    const before = latestSeq(this.#sql);
    this.ctx.storage.transactionSync(() => join(this.#sql, member, Date.now()));
    this.#sendUpdates(before);
  }

  /** Opens a device's sync connection for the member the Worker found signed in, adding them if
   *  they're new here. Takes the household's currency from the device's languages if it has
   *  none. */
  override async fetch(request: Request): Promise<Response> {
    const [memberId, memberName, sessionId, deviceId] = [
      connectionHeaders.memberId,
      connectionHeaders.memberName,
      connectionHeaders.sessionId,
      connectionHeaders.deviceId,
    ].map((header) => request.headers.get(header) ?? "");
    if (!memberId || !sessionId || !deviceId || request.headers.get("Upgrade") !== "websocket") {
      return new Response(null, { status: 400 });
    }
    if (this.#isPartial() || isOfflineLocally(memberId, Date.now())) {
      return new Response(null, { status: 503 });
    }
    this.join({ id: memberId, name: decodeURIComponent(memberName ?? "") });
    this.#takeCurrency(request.headers.get("Accept-Language"));
    const { 0: device, 1: household } = new WebSocketPair();
    const now = Date.now();
    this.#live.open(household, { memberId, sessionId, deviceId }, now);
    const { generation } = this.#sql
      .exec<{ generation: string }>("SELECT generation FROM household")
      .one();
    send(household, { case: "welcome", value: { memberId, generation } });
    this.#live.welcomed(household, now);
    await this.#wakeInTime();
    return new Response(null, { status: 101, webSocket: device });
  }

  /** Answers a device. A connection that sends anything but sync's messages is closed, and so is
   *  one open for `connectionLifetime`, or one whose message fails, as when a daily limit is
   *  reached: the device then sends what had no answer again. */
  override async webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const now = Date.now();
    const from = this.#live.from(socket);
    if (!from || typeof message === "string") return;
    if (now - from.openedAt >= connectionLifetime) {
      this.#live.close(socket, 1000, "Connect again, to check who's signed in.", now);
      return;
    }
    let received: DeviceMessage;
    try {
      received = fromBinary(DeviceMessageSchema, new Uint8Array(message));
    } catch {
      this.#live.close(socket, 1007, "That isn't a sync message.", now);
      return;
    }
    try {
      await this.#answer(socket, from.memberId, received.message, now);
    } catch (error) {
      if (isDailyLimit(error)) {
        this.#live.close(socket, syncCloseCodes.limitReached, "A daily limit is reached.", now);
        return;
      }
      console.error(`Answering a device's ${received.message.case} failed: ${error}`);
      this.#live.close(socket, 1011, "The household couldn't answer.", now);
    }
  }

  /** Lets go of the line held by a device whose connection closed. */
  override async webSocketClose(socket: WebSocket): Promise<void> {
    this.#live.closed(socket, Date.now());
  }

  /** Lets go of the line held by a device whose connection broke. */
  override async webSocketError(socket: WebSocket): Promise<void> {
    this.#live.closed(socket, Date.now());
  }

  /** Closes the connections of a session that ended. */
  endSession(sessionId: string): void {
    this.#live.endSession(sessionId, Date.now());
  }

  /** Why the household can't switch to this store yet, or null when it can. */
  whyNotReady(): Promise<string | null> {
    return this.#conversion.whyNotReady();
  }

  /** Takes everyone's sign-ins, sessions and capture keys as the household switches to this store,
   *  which keeps them from then on, and is copied every week from the next quiet hour. */
  async takeSignIns(signIns: MovedSignIns, at: number): Promise<void> {
    this.#refuseWhilePartial();
    this.#signIns.take(signIns, at, latestSeq(this.#sql));
    this.#backups.forget();
    await this.#wakeInTime();
  }

  /** Marks that the household went back to today's store, which keeps the sign-ins again, and turns
   *  Google Calendar off here. Devices connect again, so each finds out. */
  async wentBack(at: number): Promise<void> {
    if (this.#signIns.wentBack(at)) {
      this.#live.closeAll(1012, "The household went back to today's app.", Date.now());
    }
    if (!this.#signIns.switched) return;
    await this.#google.turnOffForHousehold();
    await this.#wakeInTime();
  }

  /** When the household last switched to this store and went back, or null when it never did. */
  switched(): Switched | null {
    return this.#signIns.switched;
  }

  /** What a member can see that was written since the household last switched to this store, or null
   *  when it never did. */
  writtenSince(memberId: string): WrittenSince | null {
    this.#refuseWhilePartial();
    const switched = this.#signIns.switched;
    return switched && { ...switched, written: writtenSince(this.#sql, memberId, switched) };
  }

  /** Lets a Google account in, as `SignIns` does, adding whoever is new to the household. Takes the
   *  household's currency from their languages if it has none. */
  joinWith(account: Account, acceptLanguage: string | null = null): Member | null {
    this.#refuseWhilePartial();
    const member = this.#signIns.join(account, (added) => this.join(added));
    if (member) this.#takeCurrency(acceptLanguage);
    return member;
  }

  /** Lets an email in without Google, for local development, taking the household's currency as
   *  `joinWith` does. */
  joinWithoutGoogle(email: string, acceptLanguage: string | null = null): Member | null {
    this.#refuseWhilePartial();
    const member = this.#signIns.joinWithoutGoogle(email, (added) => this.join(added));
    if (member) this.#takeCurrency(acceptLanguage);
    return member;
  }

  /** Google's id for the account a member signs in with, or null for someone who isn't one. */
  googleSubjectOf(memberId: string): string | null {
    this.#refuseWhilePartial();
    return this.#signIns.googleSubjectOf(memberId);
  }

  /** Takes an email off the household's allowlist on a local backend until it restarts. */
  removeFromAllowlistLocally(email: string): void {
    this.#signIns.removeFromAllowlistLocally(email);
  }

  /** Takes members offline on a local backend for some seconds, as if their devices lost their
   *  connection. Zero seconds ends it. Does nothing on a deployed backend. */
  takeOfflineLocally(memberIds: readonly string[], seconds: number): void {
    if (!isLocalBackend()) return;
    const now = Date.now();
    const connected = this.#live.connected();
    for (const memberId of memberIds) {
      takeOfflineLocally(memberId, seconds, now);
      if (!isOfflineLocally(memberId, now)) continue;
      for (const socket of connected.get(memberId) ?? []) {
        this.#live.close(socket, 1001, "Taken offline for a check.", now);
      }
    }
  }

  /** Ends every session of members on a local backend, as if they had signed out on each of their
   *  devices. Does nothing on a deployed backend. */
  endSessionsLocally(memberIds: readonly string[]): void {
    if (!isLocalBackend()) return;
    const connected = this.#live.connected();
    for (const memberId of memberIds) {
      this.#signIns.sessions.endAllOf(memberId);
      for (const socket of connected.get(memberId) ?? []) {
        this.#live.close(socket, syncCloseCodes.signedOut, "Nobody is signed in.", Date.now());
      }
    }
  }

  /** Starts a session for a member and returns its token. */
  async startSession(memberId: string): Promise<string> {
    this.#refuseWhilePartial();
    return this.#signIns.sessions.start(memberId);
  }

  /** Gives a member a one-time code that the iPad app exchanges for a session. */
  issueSignInCode(memberId: string): string {
    this.#refuseWhilePartial();
    return this.#signIns.sessions.issueCode(memberId);
  }

  /** Exchanges a one-time code for a new session, once, or gives null for one that isn't valid. */
  async finishSignIn(code: string): Promise<{ token: string; member: Member } | null> {
    this.#refuseWhilePartial();
    const member = this.#signIns.sessions.takeCode(code);
    return member && { token: await this.#signIns.sessions.start(member.id), member };
  }

  /** The session a token belongs to, or null once it has ended. */
  async sessionFor(token: string): Promise<LiveSession | null> {
    this.#refuseWhilePartial();
    return this.#signIns.sessions.withToken(token);
  }

  /** Ends the session a token belongs to, if it hasn't ended already. */
  async endSessionWith(token: string): Promise<void> {
    this.#refuseWhilePartial();
    return this.#signIns.sessions.end(token);
  }

  /** Makes a capture key for a member, replacing any key they had, and returns it. */
  async makeCaptureKey(memberId: string): Promise<string> {
    this.#refuseWhilePartial();
    return this.#signIns.captureKeys.make(memberId);
  }

  /** Removes a member's capture key, if they have one. */
  removeCaptureKey(memberId: string): void {
    this.#refuseWhilePartial();
    this.#signIns.captureKeys.remove(memberId);
  }

  /** A member's capture key, or null when they have none. */
  captureKeyOf(memberId: string): CaptureKey | null {
    this.#refuseWhilePartial();
    return this.#signIns.captureKeys.of(memberId);
  }

  /** Adds a task to the Inbox of a capture key's member, and sends it to their devices. */
  async capture(key: string, title: string): Promise<Captured> {
    this.#refuseWhilePartial();
    const captured = await this.#signIns.captureKeys.capture(
      key,
      title,
      (memberId, trimmed, now) => {
        const before = latestSeq(this.#sql);
        captureTask(this.ctx.storage, memberId, trimmed, now);
        this.#sendUpdates(before);
      },
    );
    await this.#wakeInTime();
    return captured;
  }

  /** What the household counts itself towards its limits: the live updates devices have sent today,
   *  by UTC, and the bytes its pictures take. */
  ownUse(): { liveUpdates: number; pictures: number } {
    return {
      liveUpdates: this.#live.updatesToday(Date.now()),
      pictures: picturesSize(this.#sql),
    };
  }

  /** Applies a member's changes, an encoded `Push`, sends what they changed to the connected
   *  devices, and answers with an encoded `PushReply`. */
  async push(memberId: string, push: Uint8Array): Promise<Uint8Array> {
    this.#check(memberId);
    return toBinary(
      PushReplySchema,
      await this.#push(null, memberId, fromBinary(PushSchema, push)),
    );
  }

  /** Answers a member's encoded `Pull` with an encoded `PullReply`. */
  pull(memberId: string, pull: Uint8Array): Uint8Array {
    this.#check(memberId);
    const { cursor, spaceId } = fromBinary(PullSchema, pull);
    const reply = pullRows(this.#sql, memberId, { cursor: Number(cursor), spaceId });
    return toBinary(PullReplySchema, reply);
  }

  /** The ink stored in an item's document, as an encoded `Ink`: none for one the member can't see. */
  ink(memberId: string, itemId: string): Uint8Array {
    this.#check(memberId);
    return toBinary(InkSchema, inkOf(this.#sql, memberId, itemId));
  }

  /** Stores the drawings and strokes of an encoded `Ink`, as moving today's ink here does. */
  keepInk(ink: Uint8Array): void {
    const { drawings, strokes } = fromBinary(InkSchema, ink);
    this.ctx.storage.transactionSync(() => {
      const seq = nextSeq(this.#sql);
      for (const drawing of drawings) {
        const own = strokes.filter(({ drawingId }) => drawingId === drawing.id);
        keepDrawing(this.#sql, drawing, own, seq);
      }
    });
  }

  /** Keeps a picture's files for a member. */
  async keepPicture(memberId: string, upload: PictureUpload): Promise<Uploaded> {
    this.#check(memberId);
    const uploaded = keepPicture(this.#sql, memberId, upload, Date.now());
    await this.#wakeInTime();
    return uploaded;
  }

  /** One of a picture's files, or null for a member who sees no line that shows it. */
  picture(memberId: string, pictureId: string, file: PictureFile): Uint8Array | null {
    this.#check(memberId);
    return pictureFile(this.#sql, memberId, pictureId, file);
  }

  /** Starts converting today's household into this store, in place of everything here, or takes the
   *  next step. `start` names the shared space for what's on calendar pages, or is empty for the
   *  first. Devices can't use the store from when it's replaced until a conversion finishes. */
  async convert({ start }: { start?: string } = {}): Promise<Step> {
    const step = await (start === undefined
      ? this.#conversion.step()
      : this.#conversion.start(start));
    if ("done" in step) await this.#wakeInTime();
    return step;
  }

  /** Whether the store is partly converted, and can't be used until a conversion finishes. */
  isConverting(): boolean {
    return this.#conversion.isUnfinished();
  }

  /** What the last conversion did, as a member may read it, or null when none finished. */
  conversionReport(memberId: string): ReportForMember | null {
    return reportFor(this.ctx.storage.kv, memberId);
  }

  /** A stored drawing as an SVG picture, or null for one the member can't see. */
  drawingPicture(memberId: string, drawingId: string): string | null {
    return drawingPicture(this.#sql, memberId, drawingId);
  }

  /** Whether the household's members can turn on Google Calendar. */
  allowsGoogleCalendar(): boolean {
    return this.#google.isAllowed();
  }

  /** Lets the household's members turn on Google Calendar, or no longer. */
  async allowGoogleCalendar(allowed: boolean): Promise<void> {
    this.#refuseWhilePartial();
    await this.#google.allow(allowed);
  }

  /** Turns Google Calendar on for the household as today's app has it, and makes the calendar of
   *  each member who's connected there. Does nothing once it's on. */
  async turnOnGoogle(moved: MovedGoogle): Promise<void> {
    this.#refuseWhilePartial();
    await this.#google.turnOnWith(moved);
    await this.#wakeInTime();
  }

  /** How Google Calendar stands in the household. */
  googleStanding(): GoogleStanding {
    return this.#google.standing();
  }

  /** Turns Google Calendar on for a member with what Google sent back, or connects them again. */
  async connectGoogle(memberId: string, given: AccessGiven): Promise<Connected> {
    this.#check(memberId);
    const connected = await this.#google.connect(memberId, given);
    await this.#wakeInTime();
    return connected;
  }

  /** Turns Google Calendar off for a member. */
  async turnOffGoogle(memberId: string): Promise<void> {
    this.#check(memberId);
    await this.#google.turnOff(memberId);
    await this.#wakeInTime();
  }

  /** The calendars in a member's Google account but Foyer's, or why they can't be listed. */
  async listOtherCalendars(memberId: string): Promise<Listing[] | OtherCalendarsProblem> {
    this.#check(memberId);
    return this.#google.listOthers(memberId);
  }

  /** Shows a member one of the calendars in their Google account, or says why it can't. */
  async showOtherCalendar(
    memberId: string,
    googleCalendarId: string,
  ): Promise<{ id: string } | OtherCalendarsProblem> {
    this.#check(memberId);
    const shown = await this.#google.showOther(memberId, googleCalendarId);
    await this.#wakeInTime();
    return shown;
  }

  /** Stops showing a member one of their other calendars. */
  async hideOtherCalendar(memberId: string, otherCalendarId: string): Promise<void> {
    this.#check(memberId);
    await this.#google.hideOther(memberId, otherCalendarId);
  }

  /** Shows a member's other calendars in the month too, or no longer. */
  async setOthersInMonth(memberId: string, shown: boolean): Promise<void> {
    this.#check(memberId);
    await this.#google.setOthersInMonth(memberId, shown);
  }

  /** Has the store be as it was at a moment in the last 30 days, since the household switched to it,
   *  the next time it starts, which `restart` makes it do now. Returns why it can't instead. */
  async rollBackTo(at: number): Promise<{ problem: string } | null> {
    const switchedAt = this.#signIns.switched?.at ?? 0;
    if (at < switchedAt + minute) {
      const since = new Date(switchedAt).toISOString();
      return {
        problem: `The household has used the new app since ${since}, and can only be rolled back to a moment at least a minute after that. To use today's Foyer again, go back instead.`,
      };
    }
    return rollBackAtNextStart(this.ctx.storage, at);
  }

  /** Restarts the store, as a deploy does, which rolls it back if `rollBackTo` asked for it. The call
   *  that makes it restart fails. */
  restart(): void {
    this.ctx.abort("Restarting to roll back.");
  }

  /** Gives the store a new generation, after it's restored, and closes every connection, so devices
   *  connect again and download everything. Returns the new generation. */
  async startNewGeneration(): Promise<string> {
    const generation = this.#renewGeneration();
    await this.#wakeInTime();
    return generation;
  }

  /** Loads a finished copy of this store from R2 in place of everything, a step at each call, as
   *  `CopyLoader` does. Until the last, the store refuses everything else. */
  async loadCopy(name: string): Promise<LoadingCopy> {
    const step = await this.#loader.load(name);
    if ("done" in step && step.done) await this.#wakeInTime();
    return step;
  }

  /** The names of this store's finished copies that can be loaded, newest first. */
  copies(): Promise<string[]> {
    return this.#loader.copies();
  }

  /** Whether the store holds only part of a copy, and can't be used until all of it is loaded. */
  isRestoring(): boolean {
    return this.#loader.isLoading;
  }

  /** Starts copying the store to R2 now, a step at each run of its alarm. */
  async startCopy(): Promise<AskedCopy> {
    this.#refuseWhilePartial();
    const started = await this.#backups.startNow();
    await this.#wakeInTime();
    return started;
  }

  /** What became of the copy that `startCopy` started last. */
  askedCopy(): AskedCopy {
    return this.#backups.asked();
  }

  /** Erases what was deleted long enough ago, once a day while there's anything to erase later,
   *  keeps members' Google calendars in step, and copies the store to R2 when a copy is due, while
   *  the household uses it. Does nothing while a copy is being loaded. */
  override async alarm(): Promise<void> {
    if (this.#loader.isLoading) return;
    const { kv } = this.ctx.storage;
    const now = Date.now();
    if ((kv.get<number>(eraseAt) ?? now + day) <= now) {
      this.ctx.storage.transactionSync(() => {
        erase(this.#sql, now);
        erasePictures(this.#sql, now);
        kv.delete(eraseAt);
      });
    }
    if (!this.#conversion.isUnfinished()) await this.#google.run();
    if (this.#signIns.areHere) await this.#backups.work();
    await this.#wakeInTime();
  }

  async #answer(
    socket: WebSocket,
    memberId: string,
    message: DeviceMessage["message"],
    now: number,
  ): Promise<void> {
    switch (message.case) {
      case "push":
        send(socket, {
          case: "pushReply",
          value: await this.#push(socket, memberId, message.value),
        });
        return;
      case "pull": {
        const { cursor, spaceId } = message.value;
        const reply = pullRows(this.#sql, memberId, { cursor: Number(cursor), spaceId });
        send(socket, { case: "pullReply", value: reply });
        return;
      }
      case "hold":
        this.#live.hold(socket, message.value.lineId, now);
        return;
      case "typing":
        this.#live.typing(socket, message.value, now);
        return;
      case "letGo":
        this.#live.letGo(socket, now);
        return;
    }
  }

  async #push(socket: WebSocket | null, memberId: string, { changes }: Push): Promise<PushReply> {
    const now = Date.now();
    const before = latestSeq(this.#sql);
    const held = this.#live.heldElsewhere(socket, now);
    let results: ChangeResult[];
    try {
      results = applyChanges(this.ctx.storage, memberId, changes, now, held);
    } finally {
      this.#sendUpdates(before);
    }
    const ids = changes.flatMap(({ change }) => idsChangedBy(change));
    this.#live.changed(socket, ids, now);
    await this.#wakeInTime();
    return create(PushReplySchema, { results });
  }

  #takeCurrency(acceptLanguage: string | null): void {
    const before = latestSeq(this.#sql);
    this.ctx.storage.transactionSync(() => takeCurrency(this.#sql, acceptLanguage));
    this.#sendUpdates(before);
  }

  #sendUpdates(after: number): void {
    if (latestSeq(this.#sql) === after) return;
    this.#google.householdChanged(after);
    for (const [memberId, sockets] of this.#live.connected()) {
      const changed = pullRows(this.#sql, memberId, { cursor: after });
      for (const socket of sockets) {
        send(socket, { case: "updates", value: { after: BigInt(after), changed } });
      }
    }
  }

  async #wakeInTime(): Promise<void> {
    if (this.#loader.isLoading) return;
    const times = [this.#nextErasure()];
    if (!this.#conversion.isUnfinished()) times.push(this.#google.nextAt());
    if (this.#signIns.areHere) times.push(this.#backups.nextAt());
    const next = times.filter((at) => at !== null);
    if (next.length === 0) return;
    const at = Math.max(Math.min(...next), Date.now());
    const set = await this.ctx.storage.getAlarm();
    if (set === null || at < set) await this.ctx.storage.setAlarm(at);
  }

  #nextErasure(): number | null {
    const { kv } = this.ctx.storage;
    const known = kv.get<number>(eraseAt);
    if (known !== undefined) return known;
    const waiting = finds(
      this.#sql,
      `SELECT 1 FROM items WHERE deleted_at IS NOT NULL
       UNION ALL SELECT 1 FROM lines WHERE deleted_at IS NOT NULL
       UNION ALL SELECT 1 FROM pictures`,
    );
    if (!waiting) return null;
    const at = Date.now() + day;
    kv.put(eraseAt, at);
    return at;
  }

  #filledFromCopy(seq: number): void {
    this.ctx.storage.transactionSync(() => {
      this.#sql.exec("UPDATE household SET last_seq = max(last_seq, ?)", seq);
      this.#sql.exec(
        "UPDATE google_connections SET state = ? WHERE refresh_token = ''",
        GoogleConnectionState.NEEDS_CONNECTING_AGAIN,
      );
    });
    migrate(this.ctx.storage);
    this.#backups.startAgain();
    this.#renewGeneration();
  }

  #renewGeneration(): string {
    const generation = newId();
    this.#sql.exec("UPDATE household SET generation = ?", generation);
    this.#live.closeAll(1012, "The household was restored.", Date.now());
    return generation;
  }

  #isPartial(): boolean {
    return this.#loader.isLoading || this.#conversion.isUnfinished();
  }

  #refuseWhilePartial(): void {
    if (this.#loader.isLoading) throw new Error(beingRestored);
    if (this.#conversion.isUnfinished()) throw new Error("The household is being converted.");
  }

  #check(memberId: string): void {
    this.#refuseWhilePartial();
    if (!finds(this.#sql, "SELECT 1 FROM members WHERE id = ?", memberId)) {
      throw new Error("There's no such member.");
    }
  }
}
