import { DurableObject } from "cloudflare:workers";
import { create, fromBinary, toBinary } from "@bufbuild/protobuf";
import { idsChangedBy, newId, type PictureFile, syncCloseCodes } from "@foyer/shared";
import {
  type ChangeResult,
  type Push,
  type PushReply,
  PushReplySchema,
  PushSchema,
} from "@foyer/shared/gen/foyer/documents/v1/change_pb";
import { GoogleConnectionState } from "@foyer/shared/gen/foyer/documents/v1/google_calendar_pb";
import { PullReplySchema, PullSchema } from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import {
  type DeviceMessage,
  DeviceMessageSchema,
} from "@foyer/shared/gen/foyer/documents/v1/sync_pb";
import { finds } from "./act";
import type { Answered, GoogleOfMember } from "./api/answering";
import { answer } from "./api/answers";
import { type AskedCopy, Backups, copyBuckets, holdsCopy } from "./backups";
import { captureTask } from "./capture";
import type { Captured, CaptureKey } from "./capture-keys";
import { applyChanges } from "./changes";
import {
  type Action,
  type ConnectionActing,
  ConnectionActions,
  type Undone,
} from "./connection-actions";
import type { AppKeys } from "./connection-keys";
import type {
  Acted,
  Acting,
  Asking,
  Connection,
  LoggedIn,
  MadeKey,
  ShareUsed,
  SigningIn,
} from "./connections";
import { answerMessage } from "./connector/server";
import type { AccessGiven, Connected } from "./google/access";
import { cannotConnect, startConnecting } from "./google/connecting";
import { Google } from "./google/google";
import type { Listing, OtherCalendarsProblem } from "./google/other-calendars";
import { isDailyLimit } from "./limits";
import { Live, send } from "./live";
import { beingRestored, CopyLoader, type LoadingCopy } from "./load-copy";
import { isLocalBackend } from "./local";
import { clockOf, MemberView } from "./member-view";
import { migrate, migrations } from "./migrations";
import { isOfflineLocally, takeOfflineLocally } from "./offline";
import {
  erasePictures,
  keepPicture,
  type PictureUpload,
  pictureFile,
  picturesSize,
  type Uploaded,
} from "./pictures";
import { erase } from "./places";
import { rollBackAtNextStart } from "./rollback";
import { latestSeq, pullRows } from "./rows";
import { SearchIndex } from "./search/indexing";
import { Models } from "./search/models";
import { PictureReader } from "./search/reading";
import {
  mostResults,
  type SearchFor,
  type SearchFound,
  type Searching,
  searchFor,
} from "./search/searching";
import { countUnits } from "./search/units";
import type { FoundSession, Member } from "./sessions";
import { type Account, type Joined, SignIns } from "./sign-ins";
import { join, takeCurrency } from "./spaces";

const minute = 60 * 1000;
const day = 24 * 60 * minute;

const eraseAt = "erase-at";

const copiesFolder = "documents/";

/** How long a connection lasts before the device has to open another, which checks its session
 *  again. */
export const connectionLifetime = day;

/** The headers in which the Worker tells the store who opens a sync connection, from which session
 *  and device. */
export const connectionHeaders = {
  memberId: "Foyer-Member",
  sessionId: "Foyer-Session",
  deviceId: "Foyer-Device",
} as const;

/** The household's store: its members and how they sign in, and its items, lines and spaces, in its
 *  own SQLite storage, with the connections of the devices that keep a copy of it. Its callers check
 *  who's signed in, and say which member it's for. */
export class Documents extends DurableObject<Env> {
  readonly #sql: SqlStorage;
  readonly #live: Live;
  readonly #google: Google;
  readonly #signIns: SignIns;
  readonly #backups: Backups;
  readonly #loader: CopyLoader;
  readonly #models: Models;
  readonly #searchIndex: SearchIndex;
  readonly #pictureReader: PictureReader;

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
    this.#google = new Google(ctx.storage, {
      heldLines: () => this.#live.heldElsewhere(null, Date.now()),
      isHere: (memberId) => this.#live.connected().has(memberId),
      sendChanges: (after) => this.#sendUpdates(after),
      whoLeft: (memberIds) => this.#signIns.whoLeft(memberIds),
      holdsCopy: holdsCopy(bindings),
    });
    this.#models = new Models((units) => countUnits(this.#sql, units, Date.now()));
    this.#searchIndex = new SearchIndex(ctx.storage, this.#models);
    this.#pictureReader = new PictureReader(ctx.storage, this.#models, (after) =>
      this.#sendUpdates(after),
    );
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  /** Adds a member, with a colour and their Inbox, or takes the new name of one who's here
   *  already. */
  join(member: { id: string; name: string }): void {
    this.#refuseWhileRestoring();
    const before = latestSeq(this.#sql);
    this.ctx.storage.transactionSync(() => join(this.#sql, member, Date.now()));
    this.#sendUpdates(before);
  }

  /** Confirms the household's storage answers. */
  ping(): string {
    return this.#sql.exec<{ status: string }>("SELECT 'ok' AS status").one().status;
  }

  /** Opens a device's sync connection for the member the Worker found signed in. Takes the
   *  household's currency from the device's languages if it has none. */
  override async fetch(request: Request): Promise<Response> {
    const [memberId, sessionId, deviceId] = [
      connectionHeaders.memberId,
      connectionHeaders.sessionId,
      connectionHeaders.deviceId,
    ].map((header) => request.headers.get(header) ?? "");
    if (!memberId || !sessionId || !deviceId || request.headers.get("Upgrade") !== "websocket") {
      return new Response(null, { status: 400 });
    }
    if (this.#loader.isLoading || isOfflineLocally(memberId, Date.now())) {
      return new Response(null, { status: 503 });
    }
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

  /** Lets a Google account in, as `SignIns` does, adding whoever is new to the household. Takes the
   *  household's currency from their languages if it has none. */
  joinWith(account: Account, acceptLanguage: string | null = null): Joined {
    this.#refuseWhileRestoring();
    const member = this.#signIns.join(account, (added) => this.join(added));
    if (member && member !== "on-hold") this.#takeCurrency(acceptLanguage);
    return member;
  }

  /** Lets an email in without Google, for local development, taking the household's currency as
   *  `joinWith` does. */
  joinWithoutGoogle(email: string, acceptLanguage: string | null = null): Joined {
    this.#refuseWhileRestoring();
    const member = this.#signIns.joinWithoutGoogle(email, (added) => this.join(added));
    if (member && member !== "on-hold") this.#takeCurrency(acceptLanguage);
    return member;
  }

  /** Google's id for the account a member signs in with, or null for someone who isn't one. */
  googleSubjectOf(memberId: string): string | null {
    this.#refuseWhileRestoring();
    return this.#signIns.googleSubjectOf(memberId);
  }

  /** Takes an email off the household's allowlist on a local backend until it restarts. */
  removeFromAllowlistLocally(email: string): void {
    this.#signIns.removeFromAllowlistLocally(email);
  }

  /** Takes the member who signs in with an email offline on a local backend for some seconds, as if
   *  their devices lost their connection. Zero seconds ends it. Does nothing on a deployed
   *  backend. */
  takeOfflineLocally(email: string, seconds: number): void {
    if (!isLocalBackend()) return;
    const now = Date.now();
    for (const memberId of this.#signIns.membersWith(email)) {
      takeOfflineLocally(memberId, seconds, now);
      if (isOfflineLocally(memberId, now)) {
        this.#live.closeAllOf(memberId, 1001, "Taken offline for a check.", now);
      }
    }
  }

  /** Ends every session of the member who signs in with an email on a local backend, as if they had
   *  signed out on each of their devices. Does nothing on a deployed backend. */
  endSessionsLocally(email: string): void {
    if (!isLocalBackend()) return;
    for (const memberId of this.#signIns.membersWith(email)) {
      this.#signIns.sessions.endAllOf(memberId);
      this.#live.closeAllOf(memberId, syncCloseCodes.signedOut, "Nobody is signed in.", Date.now());
    }
  }

  /** Starts a session for a member and returns its token. */
  async startSession(memberId: string): Promise<string> {
    this.#refuseWhileRestoring();
    return this.#signIns.sessions.start(memberId);
  }

  /** Gives a member a one-time code that the iPad app exchanges for a session. */
  issueSignInCode(memberId: string): string {
    this.#refuseWhileRestoring();
    return this.#signIns.sessions.issueCode(memberId);
  }

  /** Exchanges a one-time code for a new session, once, or gives null for one that isn't valid. */
  async finishSignIn(code: string): Promise<{ token: string; member: Member } | null> {
    this.#refuseWhileRestoring();
    const member = this.#signIns.sessions.takeCode(code);
    return member && { token: await this.#signIns.sessions.start(member.id), member };
  }

  /** The session a token belongs to, null once it has ended, or `on-hold` while nobody is let in. */
  async sessionFor(token: string): Promise<FoundSession> {
    this.#refuseWhileRestoring();
    return this.#signIns.sessions.withToken(token);
  }

  /** Ends the session a token belongs to, if it hasn't ended already, and closes its connections. */
  async endSession(token: string): Promise<void> {
    this.#refuseWhileRestoring();
    const sessionId = await this.#signIns.sessions.end(token);
    if (sessionId) this.#live.endSession(sessionId, Date.now());
  }

  /** Makes a capture key for a member, replacing any key they had, and returns it. */
  async makeCaptureKey(memberId: string): Promise<string> {
    this.#refuseWhileRestoring();
    return this.#signIns.captureKeys.make(memberId);
  }

  /** Removes a member's capture key, if they have one. */
  removeCaptureKey(memberId: string): void {
    this.#refuseWhileRestoring();
    this.#signIns.captureKeys.remove(memberId);
  }

  /** A member's capture key, or null when they have none. */
  captureKeyOf(memberId: string): CaptureKey | null {
    this.#refuseWhileRestoring();
    return this.#signIns.captureKeys.of(memberId);
  }

  /** Adds a task to the Inbox of a capture key's member, and sends it to their devices. */
  async capture(key: string, title: string): Promise<Captured> {
    this.#refuseWhileRestoring();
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

  /** Has a program with a checked name wait for a member to approve its code. Null when too many
   *  wait already. */
  async askToConnect(name: string): Promise<Asking | null> {
    this.#refuseWhileRestoring();
    const asking = await this.#signIns.connections.ask(name);
    await this.#wakeInTime();
    return asking;
  }

  /** What became of the code that was shown with a key, or null once neither works. */
  async loggedIn(key: string): Promise<LoggedIn | null> {
    this.#refuseWhileRestoring();
    return this.#signIns.connections.loggedIn(key);
  }

  /** What the program that shows a code is called, and the code as it shows it, or null when the
   *  code doesn't work any more. */
  lookUpCode(code: string): { name: string; code: string } | null {
    this.#refuseWhileRestoring();
    return this.#signIns.connections.lookUp(code);
  }

  /** Connects the program that shows a code as a member, whose days are those of a checked time
   *  zone. False when the code doesn't work any more. */
  async approveCode(memberId: string, code: string, timeZone: string): Promise<boolean> {
    this.#check(memberId);
    const approved = this.#signIns.connections.approve(code, memberId, timeZone);
    await this.#wakeInTime();
    return approved;
  }

  /** Turns down the program that shows a code. False when the code doesn't work any more. */
  declineCode(code: string): boolean {
    this.#refuseWhileRestoring();
    return this.#signIns.connections.decline(code);
  }

  /** Keeps a member's yes to an app that signs in, whose days are those of a checked time zone, and
   *  gives the code that the app collects its keys with, once. */
  async allowApp(memberId: string, app: SigningIn, timeZone: string): Promise<string> {
    this.#check(memberId);
    const code = await this.#signIns.connections.allow(app, memberId, timeZone);
    await this.#wakeInTime();
    return code;
  }

  /** Connects the app that a member said yes to, and gives its keys. Null when the code doesn't work
   *  any more, or another app has it. */
  async collectAppKeys(code: string, by: Omit<SigningIn, "name">): Promise<AppKeys | null> {
    this.#refuseWhileRestoring();
    const keys = await this.#signIns.connections.collect(code, by);
    await this.#wakeInTime();
    return keys;
  }

  /** Gives an app new keys for its refresh key. */
  async refreshAppKeys(refreshKey: string, clientId: string): Promise<Acted<AppKeys>> {
    this.#refuseWhileRestoring();
    const refreshed = await this.#signIns.connections.refresh(refreshKey, clientId);
    await this.#wakeInTime();
    return refreshed;
  }

  /** Makes a connection with a checked name and time zone for a member, and gives its key. */
  async makeConnection(memberId: string, name: string, timeZone: string): Promise<MadeKey> {
    this.#check(memberId);
    const made = await this.#signIns.connections.make(memberId, name, timeZone);
    await this.#wakeInTime();
    return made;
  }

  /** A member's connections: those that work, last used first, then those they removed. */
  connectionsOf(memberId: string): Connection[] {
    this.#check(memberId);
    return this.#signIns.connections.of(memberId);
  }

  /** Removes one of a member's connections, whose key stops working. */
  async removeConnection(memberId: string, connectionId: string): Promise<void> {
    this.#check(memberId);
    this.#signIns.connections.remove(memberId, connectionId);
    await this.#wakeInTime();
  }

  /** Has a connection that a member removed work again. False when it's erased. */
  restoreConnection(memberId: string, connectionId: string): boolean {
    this.#check(memberId);
    return this.#signIns.connections.restore(memberId, connectionId);
  }

  /** The last things one of a member's connections did, newest first, `most` at most, or null when
   *  they have no such connection. */
  actionsOf(memberId: string, connectionId: string, most: number): Action[] | null {
    return this.#actionsFor(memberId, connectionId)?.list(most).actions ?? null;
  }

  /** Takes back one thing that one of a member's connections did, or null when there's no such
   *  thing. */
  async undoAction(
    memberId: string,
    connectionId: string,
    actionId: string,
  ): Promise<Undone | null> {
    const undone = this.#actionsFor(memberId, connectionId)?.undo(actionId) ?? null;
    await this.#wakeInTime();
    return undone;
  }

  /** Who a connection's key acts for, and as which connection. */
  connectionStatus(key: string): Promise<Acted<Omit<Acting, "storage">>> {
    return this.#act(key, ({ member, connection }) => ({ member, connection }));
  }

  /** Answers a message that an app sends the connector with its key, or gives null when the key
   *  doesn't work. The household does it, not the Worker, whose requests may take only 10 ms of CPU
   *  on the free plan. */
  async answerApp(key: string, request: Request): Promise<Response | null> {
    const { is } = await this.connectionStatus(key);
    return is === "unauthenticated" ? null : answerMessage(request, key);
  }

  /** Removes the connection a key belongs to. Gives its name. */
  removeOwnConnection(key: string): Promise<Acted<{ name: string }>> {
    return this.#act(key, ({ storage, member, connection }) => {
      this.#signIns.connections.remove(member.id, connection.id, storage.sql);
      return { name: connection.name };
    });
  }

  /** Answers a call that a program makes with its key, as its member. `path` names the call, such as
   *  "foyer.api.v1.ItemService/Get", and `request` and the answer are its encoded messages. `origin`
   *  is of the address it was made to. */
  answerProgram(
    key: string,
    { path, request, origin }: { path: string; request: Uint8Array; origin: string },
  ): Promise<Acted<Answered>> {
    return this.#act(key, (as) =>
      answer(path, request, {
        ...as,
        view: new MemberView({
          sql: as.storage.sql,
          memberId: as.member.id,
          clock: clockOf(as.connection.timeZone),
          writers: () => this.#live.writers(Date.now()),
        }),
        actions: this.#actions({
          storage: as.storage,
          connectionId: as.connection.id,
          memberId: as.member.id,
          timeZone: as.connection.timeZone,
          readBy: "program",
        }),
        search: (asked) => this.#search(as.storage.sql, as.member.id, asked),
        google: this.#googleOf(as, origin),
        keepPicture: (upload) => keepPicture(this.#sql, as.member.id, upload, Date.now()),
        origin,
      }),
    );
  }

  /** What `ownUse` says, for a program that acts as a member. */
  ownUseFor(key: string): Promise<Acted<ReturnType<Documents["ownUse"]>>> {
    return this.#act(key, () => this.ownUse());
  }

  /** What the household counts itself towards its limits: the live updates devices have sent today,
   *  by UTC, the bytes its pictures take, what its connections used today of their share, and how
   *  many pictures' words were read today. */
  ownUse(): {
    liveUpdates: number;
    pictures: number;
    connections: ShareUsed;
    picturesRead: number;
  } {
    const now = Date.now();
    return {
      liveUpdates: this.#live.updatesToday(now),
      pictures: picturesSize(this.#sql),
      connections: this.#signIns.connections.usedToday(now),
      picturesRead: this.#pictureReader.readToday(now),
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

  /** Finds what a member is looking for among what they can see: at most `limit` results, or
   *  `mostResults` when it's 0 or more than that. */
  async search(
    memberId: string,
    { limit, ...asked }: SearchFor & { limit: number },
  ): Promise<SearchFound[]> {
    this.#check(memberId);
    const { found } = await this.#search(this.#sql, memberId, asked);
    return found.slice(0, limit > 0 ? Math.min(limit, mostResults) : mostResults);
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

  /** Has the store be as it was at a moment in the last 30 days, since the household uses it, the
   *  next time it starts, which `restart` makes it do now. Returns why it can't instead. */
  async rollBackTo(at: number): Promise<{ problem: string } | null> {
    const { hereSince } = this.#signIns;
    if (hereSince !== null && at < hereSince + minute) {
      const since = new Date(hereSince).toISOString();
      return {
        problem: `The household has used this store since ${since}, and can only be rolled back to a moment at least a minute after that.`,
      };
    }
    return rollBackAtNextStart(this.ctx.storage, at);
  }

  /** Restarts the store, as a deploy does, which rolls it back if `rollBackTo` asked for it. The call
   *  that makes it restart fails. */
  restart(): void {
    this.ctx.abort("Restarting to roll back.");
  }

  /** Gives the store a new generation, after it's restored, and closes every device's connection, so
   *  they connect again and download everything. Programs that act as members have to be connected
   *  again too. Returns the new generation. */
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

  /** Starts copying the store to R2 now, a step at each run of its alarm. */
  async startCopy(): Promise<AskedCopy> {
    this.#refuseWhileRestoring();
    const started = await this.#backups.startNow();
    await this.#wakeInTime();
    return started;
  }

  /** What became of the copy that `startCopy` started last. */
  askedCopy(): AskedCopy {
    return this.#backups.asked();
  }

  /** Erases what was deleted long enough ago, once a day while there's anything to erase later, and
   *  the connections and codes that ended, keeps members' Google calendars in step, copies the store
   *  to R2 when it's due, reads the words in new pictures, and indexes for search. Does nothing while
   *  a copy is being loaded. */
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
    this.#signIns.connections.erase(now);
    await this.#google.run();
    await this.#backups.work();
    await this.#pictureReader.run();
    await this.#searchIndex.run();
    await this.#wakeInTime();
  }

  #actionsFor(memberId: string, connectionId: string): ConnectionActions | null {
    this.#check(memberId);
    const found = this.#signIns.connections.ownedBy(memberId, connectionId);
    if (!found) return null;
    const { storage } = this.ctx;
    return this.#actions({
      ...{ storage, connectionId, memberId },
      ...{ timeZone: found.timeZone, readBy: "member" },
    });
  }

  #googleOf({ member, connection }: Acting, origin: string): GoogleOfMember {
    const { id: memberId } = member;
    return {
      addressToConnect: async () => {
        if (holdsCopy(this.env)) return { refused: cannotConnect.copy };
        const account = this.#signIns.googleSubjectOf(memberId) ?? "";
        const from = { memberId, app: "web", timeZone: connection.timeZone } as const;
        const address = await startConnecting(new URL(origin), account, from);
        return address ?? { refused: cannotConnect.notSetUp };
      },
      turnOff: () => this.#google.turnOff(memberId),
      listCalendars: () => this.#google.listOthers(memberId),
      showCalendar: (id) => this.#google.showOther(memberId, id),
      hideCalendar: (id) => this.#google.hideOther(memberId, id),
      showInMonth: (shown) => this.#google.setOthersInMonth(memberId, shown),
    };
  }

  #actions(as: ConnectionActing): ConnectionActions {
    return new ConnectionActions(as, {
      writers: () => this.#live.writers(Date.now()),
      changed: (since, ids) => {
        const now = Date.now();
        this.#signIns.connections.didSomething(now);
        this.#sendUpdates(since);
        this.#live.changed(null, ids, now);
      },
    });
  }

  #search(sql: SqlStorage, memberId: string, asked: SearchFor): Promise<Searching> {
    const parts = { sql, index: this.#searchIndex, models: this.#models };
    return searchFor(parts, memberId, asked);
  }

  async #act<Answer>(
    key: string,
    call: (as: Acting) => Answer | Promise<Answer>,
  ): Promise<Acted<Answer>> {
    this.#refuseWhileRestoring();
    const acted = await this.#signIns.connections.act(key, call);
    await this.#wakeInTime();
    return acted;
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
    const times = [
      this.#nextErasure(),
      this.#signIns.connections.nextAt(),
      this.#google.nextAt(),
      this.#backups.nextAt(),
      this.#pictureReader.nextAt(),
      this.#searchIndex.nextAt(),
    ];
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
    this.#searchIndex.startAgain();
    this.#renewGeneration();
  }

  #renewGeneration(): string {
    const generation = newId();
    this.#sql.exec("UPDATE household SET generation = ?", generation);
    this.#signIns.connections.endAll();
    this.#live.closeAll(1012, "The household was restored.", Date.now());
    return generation;
  }

  #refuseWhileRestoring(): void {
    if (this.#loader.isLoading) throw new Error(beingRestored);
  }

  #check(memberId: string): void {
    this.#refuseWhileRestoring();
    if (!finds(this.#sql, "SELECT 1 FROM members WHERE id = ?", memberId)) {
      throw new Error("There's no such member.");
    }
  }
}
