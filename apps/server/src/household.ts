import { DurableObject, env } from "cloudflare:workers";
import { create, fromBinary, type MessageInitShape, toBinary } from "@bufbuild/protobuf";
import {
  type ImageFileKind,
  itemTitleProblem,
  newId,
  signedOutCloseCode,
  strokeFixtureOf,
} from "@foyer/shared";
import {
  type Change,
  type DeviceMessage,
  DeviceMessageSchema,
  HouseholdMessageSchema,
  type Push,
} from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { hasLeftAllowlist, isOnAllowlist, removeFromAllowlistLocally } from "./allowlist";
import { Backups, type CopiesReader, finishedCopies } from "./backups";
import { placeAllCalendarStickers } from "./calendar-stickers";
import { Calendars, type ConnectingAnswer, type ConnectingResult } from "./calendars";
import {
  type CaptureKey,
  captureKeyOf,
  captureTask,
  dailyCaptureLimit,
  makeCaptureKey,
  removeCaptureKey,
  useCaptureKey,
} from "./capture";
import { applyPush } from "./changes";
import type { SeriesInGoogle } from "./conversion/google-series";
import {
  readPicture,
  readStrokes,
  readToday,
  type TodaysHousehold,
  type TodaysPicture,
  type TodaysSeries,
  type TodaysStroke,
} from "./conversion/today";
import { takeCurrency } from "./currency";
import { theHouseholdName } from "./households";
import { Images, type ImageUpload, imageFile, keepImage, type Uploaded } from "./images";
import { pullInk, strokesToRecord } from "./ink";
import { moveDescriptionsIntoDocuments, spaceOfLine } from "./lists";
import { type LiveConnection, LiveLane, type LivePlace, newLiveConnection } from "./live";
import {
  finishLoading,
  type Loading,
  loadNextChunk,
  putRevocationsBack,
  readManifest,
  startLoading,
} from "./load-copy";
import { householdMigrations, migrateHousehold, runJobs } from "./migrations";
import { isOfflineLocally, takeOfflineLocally } from "./offline";
import type { GoogleCalendarListing, OtherCalendarsRefusal } from "./other-calendars";
import { canSeePage } from "./pages";
import { latestSeq, nextSeq, pullRows, type RowKey, readRows, type VisibleRow } from "./rows";
import { hashSecret, newSecret } from "./secrets";
import { canSee, createFirstSpaces } from "./spaces";
import { pageOfBlock } from "./text";

/** What every member sees of a member. */
export type Member = { id: string; name: string };

/** A Google account that signed in: Google's id for it, its email and its owner's first name. */
export type GoogleAccount = { subject: string; email: string; name: string };

const day = 24 * 60 * 60 * 1000;

/** How long a session lasts without being used. */
export const sessionLifetime = 90 * day;

/** How long the iPad app has to exchange its one-time code for a session. */
export const signInCodeLifetime = 60 * 1000;

type SignInCode = { memberId: string; expiresAt: number };

/** A session that hasn't ended, and whether this use moved its last use forward. */
export type LiveSession = { sessionId: string; member: Member; renewed: boolean };

const goingAwayCloseCode = 1001;

const beingRestored = "The household is being restored. Try again in a few minutes.";

/** The headers in which the Worker tells the household whose session opens a sync connection. */
export const syncConnectionHeaders = { member: "Foyer-Member", session: "Foyer-Session" };

type SyncConnection = { memberId: string; sessionId: string; live: LiveConnection };

type HouseholdMessageInit = MessageInitShape<typeof HouseholdMessageSchema>["message"];

/** Where loading a copy into the household has got to, or why it can't. */
export type LoadingCopy = { problem: string } | { loaded: number; chunks: number; done: boolean };

const householdJobs = {
  "place calendar stickers": placeAllCalendarStickers,
  "move task descriptions into documents": moveDescriptionsIntoDocuments,
};

type Restoring = { name: string; loading?: Loading };

const restoringKey = "restoring";

/** How far back the household can be rolled back. */
export const rollbackLimit = 30 * day;

/** The household's hub, with its own SQLite storage. Starting it runs the migrations and jobs it
 *  hasn't run yet, before it answers anything. It keeps devices in sync over WebSockets, which stay
 *  open while it sleeps, and answers their "ping" with "pong" without waking. */
export class Household extends DurableObject<Env> {
  readonly #id: string;
  readonly #signInCodes = new Map<string, SignInCode>();
  readonly #alarm: EarliestAlarm;
  readonly #live: LiveLane;
  readonly #calendars: Calendars;
  readonly #backups: Backups;
  readonly #images: Images;

  constructor(ctx: DurableObjectState, bindings: Env) {
    super(ctx, bindings);
    this.#id = ctx.id.toString();
    migrateHousehold(ctx.storage);
    runJobs(ctx.storage, householdJobs);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    this.#alarm = new EarliestAlarm(ctx.storage);
    const wake = (at: number) => this.#alarm.at(at);
    this.#live = new LiveLane(
      ctx,
      (memberId, { kind, id }) =>
        kind === "page"
          ? canSeePage(ctx.storage.sql, memberId, id)
          : canSee(ctx.storage.sql, memberId, id),
      (lineId) => placeOfLine(ctx.storage.sql, lineId),
      wake,
    );
    this.#calendars = new Calendars(
      this.#id,
      ctx.storage,
      (keys) => this.#changed(keys),
      wake,
      () => ctx.getWebSockets().length > 0,
    );
    this.#backups = new Backups(ctx.storage, (bindings as { BACKUPS?: R2Bucket }).BACKUPS, wake);
    this.#images = new Images(ctx.storage, wake);
    if (!this.#restoring()) {
      this.#backups.schedule();
      this.#images.schedule();
    }
  }

  /** Opens a sync connection for the session the Worker checked, unless a copy is loading, takes
   *  the household's currency from the device's languages if it has none, and welcomes it with the
   *  latest change, generation and member. Reads Google Calendar's changes soon after. */
  override async fetch(request: Request): Promise<Response> {
    const memberId = request.headers.get(syncConnectionHeaders.member);
    const sessionId = request.headers.get(syncConnectionHeaders.session);
    if (!memberId || !sessionId || request.headers.get("Upgrade") !== "websocket") {
      return new Response(null, { status: 400 });
    }
    if (isOfflineLocally(memberId, Date.now()) || this.#restoring()) {
      return new Response(null, { status: 503 });
    }
    const { sql } = this.ctx.storage;
    const languages = request.headers.get("Accept-Language");
    const changed = this.ctx.storage.transactionSync(() => takeCurrency(sql, languages));
    this.#sendUpdates(readRows(sql, changed));
    const { 0: device, 1: household } = new WebSocketPair();
    this.ctx.acceptWebSocket(household);
    const live = newLiveConnection(Date.now());
    household.serializeAttachment({ memberId, sessionId, live } satisfies SyncConnection);
    const generation = sql
      .exec<{ generation: string }>("SELECT generation FROM household")
      .one().generation;
    sendIfOpen(household, {
      case: "welcome",
      value: { seq: BigInt(latestSeq(sql)), memberId, generation },
    });
    this.#calendars.readSoon();
    return new Response(null, { status: 101, webSocket: device });
  }

  /** Answers a device's pull, applies its pushes, and passes what it says on the live lane to the
   *  devices on its page. A connection whose session has ended is closed instead, and one that
   *  sends something other than a sync message is closed as broken. */
  override async webSocketMessage(socket: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const connection = this.#stillSignedIn(socket);
    if (!connection || typeof message === "string") return;
    let received: DeviceMessage;
    try {
      received = fromBinary(DeviceMessageSchema, new Uint8Array(message));
    } catch {
      this.#live.closed(socket);
      socket.close(1007, "That isn't a sync message.");
      return;
    }

    switch (received.message.case) {
      case "pull": {
        const { sql } = this.ctx.storage;
        const { pageId } = received.message.value;
        const cursor = Number(received.message.value.cursor);
        const page =
          pageId === ""
            ? pullRows(sql, connection.memberId, cursor)
            : pullInk(sql, connection.memberId, pageId, cursor);
        const value = { rows: page.rows, cursor: BigInt(page.cursor), done: page.done, pageId };
        sendIfOpen(socket, { case: "pullReply", value });
        return;
      }
      case "push":
        this.#push(socket, connection.memberId, received.message.value);
        return;
      case "enter":
        this.#live.enter(socket, received.message.value.pageId, received.message.value.listSpaceId);
        return;
      case "leave":
        this.#live.leave(socket);
        return;
      case "point": {
        const { x, y, stickerId } = received.message.value;
        this.#live.point(socket, x, y, stickerId);
        return;
      }
      case "lock":
        this.#live.lock(socket, received.message.value.lineId);
        return;
      case "unlock":
        this.#live.unlock(socket, received.message.value.lineId);
        return;
      case "typing": {
        const { lineId, text, caret } = received.message.value;
        this.#live.typing(socket, lineId, text, caret);
        return;
      }
    }
  }

  /** Takes a device whose connection closed off its page. */
  override async webSocketClose(socket: WebSocket): Promise<void> {
    this.#live.closed(socket);
  }

  /** Takes a device whose connection broke off its page. */
  override async webSocketError(socket: WebSocket): Promise<void> {
    this.#live.closed(socket);
  }

  /** Takes silent devices off their pages, ends locks nobody types in, keeps Google calendars in
   *  step, copies the household to R2 when a copy is due and deletes pictures no sticker shows.
   *  Does nothing while a copy is being loaded. */
  override alarm(): Promise<void> {
    return this.#alarm.run(async () => {
      if (this.#restoring()) return;
      this.#live.checkForSilence();
      this.#live.checkLocks();
      this.#images.work(Date.now());
      await this.#calendars.work();
      await this.#backups.work();
    });
  }

  #push(sender: WebSocket, memberId: string, push: Push): void {
    const { sql } = this.ctx.storage;
    const now = Date.now();
    sql.exec("DELETE FROM changes WHERE received_at <= ?", now - sessionLifetime);
    const { results, changed, unchanged } = applyPush(this.ctx.storage, memberId, push, now, (id) =>
      this.#live.writerOf(id),
    );
    const saved = push.changes.flatMap(({ change }, index) => {
      const lineId = savedLineOf(change);
      return lineId !== null && results[index]?.result.case === "seq" ? [lineId] : [];
    });
    if (saved.length > 0) this.#live.saved(sender, saved);
    this.#sendUpdates(readRows(sql, changed));
    if (changed.length > 0) this.#live.checkSight();
    if (changed.some(({ kind }) => kind === "space" || kind === "item")) this.#calendars.soon();
    const asTheyAre = readRows(sql, unchanged)
      .filter(({ visibleTo }) => visibleTo === null || visibleTo === memberId)
      .map(({ row }) => row);
    if (asTheyAre.length > 0) sendIfOpen(sender, { case: "updates", value: { rows: asTheyAre } });
    sendIfOpen(sender, { case: "committed", value: { pushId: push.pushId, results } });
  }

  #changed(keys: RowKey[]): void {
    this.#sendUpdates(readRows(this.ctx.storage.sql, keys));
    if (keys.length > 0) this.#live.checkSight();
  }

  #sendUpdates(rows: VisibleRow[]): void {
    if (rows.length === 0) return;
    const encoded = new Map<string, Uint8Array | null>();
    for (const socket of this.ctx.getWebSockets()) {
      const connection = this.#stillSignedIn(socket);
      if (!connection) continue;
      const { memberId } = connection;
      let message = encoded.get(memberId);
      if (message === undefined) {
        const visible = rows
          .filter(({ visibleTo }) => visibleTo === null || visibleTo === memberId)
          .map(({ row }) => row);
        message = visible.length > 0 ? encode({ case: "updates", value: { rows: visible } }) : null;
        encoded.set(memberId, message);
      }
      if (message) sendBytesIfOpen(socket, message);
    }
  }

  #stillSignedIn(socket: WebSocket): SyncConnection | null {
    if (this.#restoring()) {
      this.#live.closed(socket);
      closeIfOpen(socket, goingAwayCloseCode, beingRestored);
      return null;
    }
    const connection = socket.deserializeAttachment() as SyncConnection | null;
    if (connection && this.#liveSession("id", connection.sessionId)) return connection;
    this.#live.closed(socket);
    closeIfOpen(socket, signedOutCloseCode, "The session has ended.");
    return null;
  }

  /** How many positions devices sent on the live lane today, by UTC, against its daily limit. */
  positionsToday(): number {
    return this.#live.pointsToday(Date.now());
  }

  /** Confirms the household's SQLite storage answers. */
  ping(): string {
    return this.ctx.storage.sql.exec<{ status: string }>("SELECT 'ok' AS status").one().status;
  }

  /** Lets a Google account in when its email is on the allowlist, as the member who signed in with
   *  it before, or as a new member with their first spaces, sent to connected devices. Takes the
   *  household's currency from their languages if it has none. Null for an account not let in. */
  join(account: GoogleAccount, acceptLanguage: string | null = null): Member | null {
    this.#refuseWhileRestoring();
    if (!isOnAllowlist(account.email, this.#id)) return null;
    const { sql } = this.ctx.storage;
    const [existing] = sql
      .exec<Member>("SELECT id, name FROM members WHERE google_subject = ?", account.subject)
      .toArray();
    if (existing) {
      const changed = this.ctx.storage.transactionSync(() => {
        sql.exec("UPDATE members SET email = ? WHERE id = ?", account.email, existing.id);
        return takeCurrency(sql, acceptLanguage);
      });
      this.#sendUpdates(readRows(sql, changed));
      return existing;
    }
    const member = { id: newId(), name: account.name };
    const changed = this.ctx.storage.transactionSync(() => {
      const seq = nextSeq(sql);
      sql.exec(
        "INSERT INTO members (id, email, google_subject, name, joined_at, seq) VALUES (?, ?, ?, ?, ?, ?)",
        member.id,
        account.email,
        account.subject,
        member.name,
        Date.now(),
        seq,
      );
      createFirstSpaces(sql, member.id, seq);
      return takeCurrency(sql, acceptLanguage);
    });
    this.#sendUpdates(readRows(sql, [{ kind: "member", id: member.id }, ...changed]));
    return member;
  }

  /** Whether a member can see a space, and so its items: every member sees every shared space, and
   *  only its owner sees an Inbox or a personal space. */
  canSee(memberId: string, spaceId: string): boolean {
    return canSee(this.ctx.storage.sql, memberId, spaceId);
  }

  /** Lets an email on the allowlist in without Google, for local development: as the first member
   *  who signed in with it, or as a new member named after it, taking the household's currency as
   *  `join` does. Returns null for an email that isn't let in. */
  joinWithoutGoogle(email: string, acceptLanguage: string | null = null): Member | null {
    this.#refuseWhileRestoring();
    const address = email.trim().toLowerCase();
    if (!isOnAllowlist(address, this.#id)) return null;
    const [existing] = this.ctx.storage.sql
      .exec<Member>(
        "SELECT id, name FROM members WHERE lower(email) = ? ORDER BY joined_at LIMIT 1",
        address,
      )
      .toArray();
    if (existing) {
      const { sql } = this.ctx.storage;
      const changed = this.ctx.storage.transactionSync(() => takeCurrency(sql, acceptLanguage));
      this.#sendUpdates(readRows(sql, changed));
      return existing;
    }
    const name = address.split("@")[0] ?? "";
    return this.join({ subject: `dev:${address}`, email: address, name }, acceptLanguage);
  }

  /** Google's id for the account a member signs in with, or null for a member who doesn't
   *  exist. */
  googleSubjectOf(memberId: string): string | null {
    const [member] = this.ctx.storage.sql
      .exec<{ google_subject: string }>("SELECT google_subject FROM members WHERE id = ?", memberId)
      .toArray();
    return member?.google_subject ?? null;
  }

  /** Which of these members have left the household, being off its allowlist. */
  whoLeft(memberIds: string[]): string[] {
    return this.ctx.storage.sql
      .exec<{ id: string; email: string }>(
        "SELECT id, email FROM members WHERE id IN (SELECT value FROM json_each(?))",
        JSON.stringify(memberIds),
      )
      .toArray()
      .filter(({ email }) => hasLeftAllowlist(email, this.#id))
      .map(({ id }) => id);
  }

  /** Google's ids for the calendars Foyer made for the household's spaces. */
  spaceCalendars(): string[] {
    return this.ctx.storage.sql
      .exec<{ id: string }>("SELECT google_calendar_id AS id FROM space_calendars")
      .toArray()
      .map(({ id }) => id);
  }

  /** Connects a member's Google account with what Google sent back after they allowed access to
   *  Foyer's calendars, then makes the calendars their spaces wait for. Every device of theirs
   *  receives their connection, and every member who sees a space they hold its new state. */
  connectGoogle(memberId: string, answer: ConnectingAnswer): Promise<ConnectingResult> {
    this.#refuseWhileRestoring();
    return this.#calendars.connect(memberId, answer);
  }

  /** Takes an email off this household's allowlist on a local backend until it restarts, and has
   *  its member leave the household's Google calendars now. Does nothing on a deployed backend. */
  removeFromAllowlistLocally(email: string): void {
    removeFromAllowlistLocally(email, this.#id);
    this.#calendars.soon();
  }

  /** Takes the members who signed in with an email offline on a local backend for some seconds, as
   *  if their devices lost their connection: closes their sync connections and refuses new ones.
   *  Zero seconds ends it. Does nothing on a deployed backend. */
  takeOfflineLocally(email: string, seconds: number): void {
    const now = Date.now();
    const members = this.ctx.storage.sql
      .exec<{ id: string }>(
        "SELECT id FROM members WHERE lower(email) = ?",
        email.trim().toLowerCase(),
      )
      .toArray()
      .map(({ id }) => id);
    for (const memberId of members) takeOfflineLocally(memberId, seconds, now);
    for (const socket of this.ctx.getWebSockets()) {
      const connection = socket.deserializeAttachment() as SyncConnection | null;
      if (!connection || !isOfflineLocally(connection.memberId, now)) continue;
      this.#live.closed(socket);
      closeIfOpen(socket, goingAwayCloseCode, "Taken offline for a check.");
    }
  }

  /** A page's strokes as a stroke fixture, or those of the page someone drew on last when none is
   *  given. Null when it has no ink. Only a local backend asks, to record fixtures. */
  strokesToRecord(pageId: string | null): { pageId: string; strokes: unknown[] } | null {
    const found = strokesToRecord(this.ctx.storage.sql, pageId);
    return found && { pageId: found.pageId, strokes: strokeFixtureOf(found.strokes) };
  }

  /** The calendars in a member's Google account other than Foyer's, which they can show on their
   *  Calendar, or why they can't. */
  listGoogleCalendars(memberId: string): Promise<GoogleCalendarListing[] | OtherCalendarsRefusal> {
    this.#refuseWhileRestoring();
    return this.#calendars.listGoogleCalendars(memberId);
  }

  /** Shows one of a member's Google calendars on their Calendar, to them alone, and returns the
   *  other calendar showing it, or why it can't. */
  showGoogleCalendar(
    memberId: string,
    googleCalendarId: string,
  ): Promise<string | OtherCalendarsRefusal> {
    this.#refuseWhileRestoring();
    return this.#calendars.showGoogleCalendar(memberId, googleCalendarId);
  }

  /** Stops showing one of a member's other calendars, and forgets its events. */
  hideGoogleCalendar(memberId: string, otherCalendarId: string): void {
    this.#refuseWhileRestoring();
    this.#calendars.hideGoogleCalendar(memberId, otherCalendarId);
  }

  /** Disconnects a member's Google account, revoking Foyer's access at Google. The spaces they hold
   *  become paused. */
  disconnectGoogle(memberId: string): Promise<void> {
    this.#refuseWhileRestoring();
    return this.#calendars.disconnect(memberId);
  }

  /** Everything the new store is converted from, but for ink and pictures' files. */
  readToday(): TodaysHousehold {
    this.#refuseWhileRestoring();
    return readToday(this.ctx.storage.sql);
  }

  /** What Google has of these repeating events, in the same order, as many as one run's calls
   *  allow. */
  readSeries(series: TodaysSeries[]): Promise<SeriesInGoogle[]> {
    this.#refuseWhileRestoring();
    return this.#calendars.readSeries(series);
  }

  /** The strokes on a page that aren't erased. */
  readStrokes(pageId: string): TodaysStroke[] {
    this.#refuseWhileRestoring();
    return readStrokes(this.ctx.storage.sql, pageId);
  }

  /** A picture's files, with who uploaded them and when, or null when they never arrived. */
  readPicture(imageId: string): TodaysPicture | null {
    this.#refuseWhileRestoring();
    return readPicture(this.ctx.storage.sql, imageId);
  }

  /** Starts a session for a member and returns its token, of which only a hash is stored. Removes
   *  the sessions that ended unused, and soon disconnects any member who left the allowlist. */
  async startSession(memberId: string): Promise<string> {
    this.#refuseWhileRestoring();
    this.#calendars.soon();
    const token = newSecret();
    const tokenHash = await hashSecret(token);
    const now = Date.now();
    const { sql } = this.ctx.storage;
    sql.exec("DELETE FROM sessions WHERE last_used_at <= ?", now - sessionLifetime);
    sql.exec(
      "INSERT INTO sessions (id, token_hash, member_id, created_at, last_used_at) VALUES (?, ?, ?, ?, ?)",
      newId(),
      tokenHash,
      memberId,
      now,
      now,
    );
    return token;
  }

  /** Gives a member a one-time code, valid for a minute, that the iPad app exchanges for a session.
   *  Codes are only kept in memory. */
  issueSignInCode(memberId: string): string {
    const code = newSecret();
    this.#signInCodes.set(code, { memberId, expiresAt: Date.now() + signInCodeLifetime });
    return code;
  }

  /** Exchanges a one-time code for a new session, once. Returns null for a code that was never
   *  given, was used, or expired, and for a member whose email has left the allowlist. */
  async finishSignIn(code: string): Promise<{ token: string; member: Member } | null> {
    this.#refuseWhileRestoring();
    const now = Date.now();
    const signInCode = this.#signInCodes.get(code);
    for (const [given, { expiresAt }] of this.#signInCodes) {
      if (given === code || expiresAt <= now) this.#signInCodes.delete(given);
    }
    if (!signInCode || signInCode.expiresAt <= now) return null;

    const [member] = this.ctx.storage.sql
      .exec<Member & { email: string }>(
        "SELECT id, name, email FROM members WHERE id = ?",
        signInCode.memberId,
      )
      .toArray();
    if (!member || !isOnAllowlist(member.email, this.#id)) return null;
    return {
      token: await this.startSession(member.id),
      member: { id: member.id, name: member.name },
    };
  }

  /** The session a token belongs to, or null once it has ended. A session ends after 90 days
   *  without use, or once its member's email leaves the allowlist. Using a session moves its last
   *  use forward at most once a day, and `renewed` says when this use did. */
  async sessionFor(token: string): Promise<LiveSession | null> {
    this.#refuseWhileRestoring();
    return this.#liveSession("token_hash", await hashSecret(token));
  }

  /** Ends the session a token belongs to, if it hasn't ended already, and closes its sync
   *  connections. */
  async endSession(token: string): Promise<void> {
    this.#refuseWhileRestoring();
    this.ctx.storage.sql.exec("DELETE FROM sessions WHERE token_hash = ?", await hashSecret(token));
    for (const socket of this.ctx.getWebSockets()) this.#stillSignedIn(socket);
  }

  /** Makes a capture key for a member, replacing any key they had, and returns it. */
  makeCaptureKey(memberId: string): Promise<string> {
    this.#refuseWhileRestoring();
    return makeCaptureKey(this.ctx.storage, memberId, Date.now());
  }

  /** Removes a member's capture key, if they have one. */
  removeCaptureKey(memberId: string): void {
    this.#refuseWhileRestoring();
    removeCaptureKey(this.ctx.storage.sql, memberId);
  }

  /** A member's capture key, or null when they have none. */
  captureKeyOf(memberId: string): CaptureKey | null {
    return captureKeyOf(this.ctx.storage.sql, memberId);
  }

  /** Adds a task to the Inbox of a capture key's member, as their device would, and sends it to
   *  their devices. The key must be current, its member on the allowlist, and under the day's
   *  limit. The title is trimmed, and its problem returned if it has one. */
  async capture(
    key: string,
    title: string,
  ): Promise<"captured" | "unauthenticated" | "limited" | { problem: string }> {
    this.#refuseWhileRestoring();
    const now = Date.now();
    const { sql } = this.ctx.storage;
    const used = await useCaptureKey(sql, key, now);
    if (!used || !isOnAllowlist(used.email, this.#id)) return "unauthenticated";
    if (used.capturesToday >= dailyCaptureLimit) return "limited";
    const trimmed = title.trim();
    const problem = itemTitleProblem(trimmed);
    if (problem) return { problem };
    this.#sendUpdates(readRows(sql, captureTask(this.ctx.storage, used, trimmed, now)));
    return "captured";
  }

  /** Keeps a picture and its thumbnail that a member uploads for a note's page, as `keepImage`
   *  says. */
  uploadImage(memberId: string, upload: ImageUpload): Uploaded {
    this.#refuseWhileRestoring();
    const uploaded = keepImage(this.ctx.storage.sql, memberId, upload, Date.now());
    if (uploaded === "uploaded") this.#images.schedule();
    return uploaded;
  }

  /** One of a picture's files, for a member who sees its page, or null. */
  imageFile(memberId: string, imageId: string, kind: ImageFileKind): Uint8Array | null {
    this.#refuseWhileRestoring();
    return imageFile(this.ctx.storage.sql, memberId, imageId, kind);
  }

  /** Rolls the household back to how it was at a moment in the last 30 days, the next time it
   *  starts, which `restart` makes it do now. Returns why it can't instead. */
  async rollBackTo(at: number): Promise<{ problem: string } | null> {
    const now = Date.now();
    if (!Number.isFinite(at) || at >= now) return { problem: "That moment hasn't passed yet." };
    if (at < now - rollbackLimit)
      return { problem: "Only the last 30 days can be rolled back to." };
    let bookmark: string;
    try {
      bookmark = await this.ctx.storage.getBookmarkForTime(at);
    } catch (error) {
      return { problem: `The household can't be rolled back: ${(error as Error).message}` };
    }
    await this.ctx.storage.onNextSessionRestoreBookmark(bookmark);
    return null;
  }

  /** Restarts the household, as a deploy does, which rolls it back if `rollBackTo` asked for it.
   *  The call that makes it restart fails. */
  restart(): void {
    this.ctx.abort("Restarting to roll back.");
  }

  /** Gives the household a new generation, after it's restored, and closes every connection, so
   *  devices connect again, drop what they received and download the household again. Returns
   *  the new generation. */
  startNewGeneration(): string {
    const generation = newId();
    this.ctx.storage.sql.exec("UPDATE household SET generation = ?", generation);
    this.#closeEveryConnection("The household was restored.");
    return generation;
  }

  /** Loads a finished copy from R2 in place of everything, a step at each call: the first empties
   *  the household, each next loads a chunk, and the last gives it a new generation. Until then,
   *  the household refuses everything else. Naming another copy starts again with it. */
  async loadCopy(name: string): Promise<LoadingCopy> {
    const bucket = this.#copies();
    if (!bucket) return { problem: "This backend has no copies to load." };
    const { storage } = this.ctx;
    const restoring = storage.kv.get<Restoring>(restoringKey);
    const loading = restoring?.name === name ? restoring.loading : undefined;
    if (!loading) {
      const manifest = await readManifest(bucket, name);
      if (!manifest) {
        const finished = await finishedCopies(bucket);
        const listed =
          finished.length > 0
            ? `The finished copies are ${finished.join(", ")}.`
            : "There are no finished copies.";
        return { problem: `There's no finished copy named “${name}”. ${listed}` };
      }
      if (manifest.migration > householdMigrations.length) {
        return { problem: "That copy was made by newer code than this backend runs." };
      }
      storage.kv.put(restoringKey, { name } satisfies Restoring);
      this.#closeEveryConnection(beingRestored);
      const started = startLoading(storage, name, manifest);
      storage.kv.put(restoringKey, { name, loading: started } satisfies Restoring);
      return { loaded: 0, chunks: started.chunks, done: false };
    }
    const next = await loadNextChunk(storage, bucket, loading);
    if (next) {
      storage.kv.put(restoringKey, { name, loading: next } satisfies Restoring);
      return { loaded: next.loaded, chunks: next.chunks, done: false };
    }
    finishLoading(storage, loading);
    migrateHousehold(storage);
    runJobs(storage, householdJobs);
    putRevocationsBack(storage);
    storage.kv.delete(restoringKey);
    this.startNewGeneration();
    this.#calendars.soon();
    this.#calendars.readSoon();
    this.#backups.schedule();
    this.#images.schedule();
    return { loaded: loading.chunks, chunks: loading.chunks, done: true };
  }

  /** The names of the finished copies this backend can load, newest first. */
  async copies(): Promise<string[]> {
    const bucket = this.#copies();
    return bucket ? finishedCopies(bucket) : [];
  }

  #copies(): CopiesReader | undefined {
    const { BACKUPS, COPIES } = this.env as { BACKUPS?: R2Bucket; COPIES?: CopiesReader };
    return BACKUPS ?? COPIES;
  }

  #restoring(): boolean {
    return this.ctx.storage.kv.get(restoringKey) !== undefined;
  }

  #refuseWhileRestoring(): void {
    if (this.#restoring()) throw new Error(beingRestored);
  }

  #closeEveryConnection(reason: string): void {
    for (const socket of this.ctx.getWebSockets()) {
      this.#live.closed(socket);
      closeIfOpen(socket, goingAwayCloseCode, reason);
    }
  }

  #liveSession(by: "id" | "token_hash", value: string): LiveSession | null {
    const { sql } = this.ctx.storage;
    const [session] = sql
      .exec<{ id: string; last_used_at: number; member_id: string; name: string; email: string }>(
        `SELECT sessions.id, sessions.last_used_at, members.id AS member_id, members.name, members.email
         FROM sessions JOIN members ON members.id = sessions.member_id
         WHERE sessions.${by} = ?`,
        value,
      )
      .toArray();
    if (!session) return null;

    const now = Date.now();
    if (session.last_used_at <= now - sessionLifetime) {
      sql.exec("DELETE FROM sessions WHERE id = ?", session.id);
      return null;
    }
    if (!isOnAllowlist(session.email, this.#id)) {
      sql.exec("DELETE FROM sessions WHERE member_id = ?", session.member_id);
      return null;
    }
    const renewed = session.last_used_at <= now - day;
    if (renewed) sql.exec("UPDATE sessions SET last_used_at = ? WHERE id = ?", now, session.id);
    return {
      sessionId: session.id,
      member: { id: session.member_id, name: session.name },
      renewed,
    };
  }
}

class EarliestAlarm {
  readonly #storage: DurableObjectStorage;
  #setting = Promise.resolve();
  #running = 0;
  #setInRun = false;

  constructor(storage: DurableObjectStorage) {
    this.#storage = storage;
  }

  at(time: number): void {
    const duringRun = this.#running > 0;
    this.#setting = this.#setting
      .then(async () => {
        const current = await this.#storage.getAlarm();
        const running = duringRun && !this.#setInRun && current !== null && current <= Date.now();
        if (current === null || running || time < current) {
          await this.#storage.setAlarm(time);
          if (duringRun) this.#setInRun = true;
        }
      })
      .catch((error) => console.error(`Setting the household's alarm failed: ${error}`));
  }

  async run(work: () => Promise<void>): Promise<void> {
    this.#running += 1;
    this.#setInRun = false;
    try {
      await work();
    } finally {
      this.#running -= 1;
    }
  }
}

/** The one household this deployment holds. */
export function theHousehold(): DurableObjectStub<Household> {
  return env.HOUSEHOLD.getByName(theHouseholdName);
}

function encode(message: HouseholdMessageInit): Uint8Array {
  return toBinary(HouseholdMessageSchema, create(HouseholdMessageSchema, { message }));
}

function sendIfOpen(socket: WebSocket, message: HouseholdMessageInit): void {
  sendBytesIfOpen(socket, encode(message));
}

function sendBytesIfOpen(socket: WebSocket, message: Uint8Array): void {
  try {
    socket.send(message);
  } catch {}
}

function closeIfOpen(socket: WebSocket, code: number, reason: string): void {
  try {
    socket.close(code, reason);
  } catch {}
}

function placeOfLine(sql: SqlStorage, lineId: string): LivePlace | null {
  const pageId = pageOfBlock(sql, lineId);
  if (pageId !== null) return { kind: "page", id: pageId };
  const spaceId = spaceOfLine(sql, lineId);
  return spaceId === null ? null : { kind: "list", id: spaceId };
}

function savedLineOf(change: Change["change"]): string | null {
  switch (change.case) {
    case "textBlockEdit":
      return change.value.blockId;
    case "listLineEdit":
    case "listLineToTask":
      return change.value.lineId;
    case "itemSetTitle":
    case "taskToListLine":
      return change.value.itemId;
    default:
      return null;
  }
}
