import { fromBinary, toBinary } from "@bufbuild/protobuf";
import {
  type ChangeValue,
  holdLifetime,
  limitsLiftAt,
  needsConnection,
  newId,
} from "@foyer/shared";
import { ChangeSchema, type PushReply } from "@foyer/shared/gen/foyer/documents/v1/change_pb";
import { type PullReply, type Row, RowSchema } from "@foyer/shared/gen/foyer/documents/v1/row_pb";
import type { Holds, Typed, Updates, Welcome } from "@foyer/shared/gen/foyer/documents/v1/sync_pb";
import { Connection, type ConnectionState, type OpenSocket, type Received } from "./connection";
import { foresee } from "./foresee";
import { type KeptDifference, Outbox, type RefusedChange } from "./outbox";
import { type KeptAt, keyOf, nameProblem, noRows, type Rows, RowsEditor, rowsWithin } from "./rows";
import { type CopyState, emptyCopy, type KeptRow, type Storage, type Unsent } from "./storage";
import { Writing } from "./writing";

/** A picture's files, as they're uploaded. */
export type PictureFiles = { pictureId: string; picture: Uint8Array; thumbnail: Uint8Array };

/** Sends a picture's files to the household. Gives null once it has them, or why it doesn't take
 *  them, and throws when it can't be reached. */
export type UploadPicture = (files: PictureFiles) => Promise<{ refused: string } | null>;

/** Where a picture made on this device is, until the household has its line. */
export type PictureState = "waiting" | "sending" | "sent" | "failed";

/** Another device's person writing in a line, with what they've typed there, once anything. */
export type Writer = { memberId: string; typed: { text: string; caret: number } | null };

/** What the app shows, replaced whole whenever any of it changes. */
export type SyncState = {
  /** Whether what the device keeps has been read. */
  loaded: boolean;
  /** Whether the device has had a whole copy of the household. */
  complete: boolean;
  connection: ConnectionState;
  /** The household as the person sees it, with what they did that's still waiting. */
  rows: Rows;
  /** How many things they did wait to be sent, and since when. */
  waiting: { count: number; since: number | null };
  /** Who else is writing where, by the line's or the item's id. */
  writers: ReadonlyMap<string, Writer>;
  /** The line this device's person is writing in, and what it says. */
  writing: { id: string; text: string } | null;
  /** The id of the line or the item they were writing in when the connection was lost, while they
   *  can still go on there. */
  staysOpen: string | null;
  /** The pictures that aren't in the household yet, by picture id. */
  pictures: ReadonlyMap<string, PictureState>;
};

/** What sync needs of the device it runs on. */
export type SyncOptions = {
  memberId: string;
  storage: Storage;
  openSocket: OpenSocket;
  uploadPicture: UploadPicture;
  /** Told of each change the household refuses. */
  onRefused?: (refused: RefusedChange) => void;
  /** Told why the household doesn't take a picture, which stays here as one that failed. */
  onPictureRefused?: (why: string) => void;
  /** Told of each item or line that goes, just before it does, with the member who deleted it, or
   *  none when it moved out of this member's sight. */
  onGone?: (id: string, deletedBy: string) => void;
  /** Told once nobody is signed in any more, or someone else is. */
  onEnded?: () => void;
};

/** How long the app is out of sight before its connection rests, in milliseconds: sooner than phones
 *  and iPads stop an app there, after which it can't close its connection any more. */
export const restAfter = 3_000;

const staysOpenFor = 10_000;

type Asking = { for: "push" } | { for: "pull"; spaceId: string; cursor: number };

type HeldLine = Writer & { until: number };

/** Keeps a device in step with the household for one member: a copy of everything they see, what they
 *  did that waits to be sent, the lines people write in, and the connection for all of it. */
export class Sync {
  readonly memberId: string;
  readonly #options: SyncOptions;
  readonly #storage: Storage;
  readonly #connection: Connection;
  readonly #outbox = new Outbox();
  readonly #seqs = new Map<string, number>();
  readonly #pictures = new Map<string, PictureState>();
  readonly #files = new Map<string, PictureFiles>();
  readonly #deleted = new Map<string, KeptAt[]>();
  readonly #neverMade = new Map<string, Promise<PictureFiles | null>>();
  readonly #listeners = new Set<() => void>();
  #copy: CopyState = emptyCopy("");
  #known: Rows = noRows;
  #welcomed = false;
  #caughtUp = false;
  #asking: Asking | null = null;
  #inSpace = { spaceId: "", cursor: 0 };
  #company = { others: false, own: false };
  #showsFrom = 0;
  #writers = new Map<string, HeldLine>();
  #writersTimer: ReturnType<typeof setTimeout> | undefined;
  #restTimer: ReturnType<typeof setTimeout> | undefined;
  #leftAt: number | null = null;
  #writing: Writing | null = null;
  #staysOpen: string | null = null;
  #closeTimer: ReturnType<typeof setTimeout> | undefined;
  #held: string | null = null;
  #letsGo = false;
  #stopped = false;
  #state: SyncState = {
    loaded: false,
    complete: false,
    connection: "opening",
    rows: noRows,
    waiting: { count: 0, since: null },
    writers: new Map(),
    writing: null,
    staysOpen: null,
    pictures: new Map(),
  };

  constructor(options: SyncOptions) {
    this.#options = options;
    this.memberId = options.memberId;
    this.#storage = options.storage;
    this.#connection = new Connection(newId(), options.openSocket, {
      received: (message) => this.#receive(message),
      changed: (state) => this.#connectionChanged(state),
    });
  }

  /** What the app shows now. */
  get state(): SyncState {
    return this.#state;
  }

  /** Calls a listener whenever the state changes, until the function it gives back is called. */
  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Reads what the device keeps, shows it, then connects. */
  async start(): Promise<void> {
    const kept = await this.#storage.load();
    if (this.#stopped) return;
    if (kept.copy) {
      const editor = new RowsEditor(noRows);
      for (const { key, seq, row } of kept.rows) {
        this.#seqs.set(key, seq);
        if (row) editor.take(fromBinary(RowSchema, row).row);
      }
      this.#known = editor.rows;
      const { copy } = kept;
      const again = { cursor: 0, complete: false, lacksRows: false };
      this.#copy = copy.lacksRows ? { ...copy, ...again } : copy;
    }
    this.#restoreUnsent(kept);
    this.#publish({ loaded: true });
    this.#connection.open();
  }

  /** Makes the changes one thing a person did takes, all or none. They show at once, and are sent as
   *  soon as they can be. Gives false, and makes none, for what needs a connection while there's
   *  none: words that were already there, the Budget's plan, and sharing a space. */
  make(...changes: ChangeValue[]): boolean {
    if (!this.canMake(...changes)) return false;
    this.#put(changes.map((change) => this.#sayingWhatItReplaces(change)));
    return true;
  }

  /** Whether `make` would make these changes now. */
  canMake(...changes: ChangeValue[]): boolean {
    const { item, line } = this.#state.rows;
    const inPlan = (id: string) =>
      item.get(id)?.budget !== undefined || (line.get(id)?.budgetKind ?? 0) !== 0;
    return !changes.some((change) =>
      needsConnection(change, inPlan) ? !this.#isOnline() : this.#changesClosedWords(change),
    );
  }

  /** What `rows` would be once these changes were made, without making them. */
  foresee(rows: Rows, changes: readonly ChangeValue[], at = Date.now()): Rows {
    const foreseen = changes.map((change) => ({ change, at }));
    return foresee(rows, foreseen, this.memberId, this.#deleted);
  }

  /** Makes changes that add a line for a picture, whose files are sent first. */
  makePicture(files: PictureFiles, ...changes: ChangeValue[]): void {
    this.#pictures.set(files.pictureId, "waiting");
    this.#files.set(files.pictureId, files);
    this.#storage.keepPicture({ ...files, uploaded: false });
    this.#put(changes);
  }

  /** The files of a picture that isn't in the household yet, or null for any other. */
  async pictureFiles(pictureId: string): Promise<PictureFiles | null> {
    if (!this.#pictures.has(pictureId)) return null;
    return this.#files.get(pictureId) ?? this.#storage.readPicture(pictureId);
  }

  /** Sends a picture that failed again. */
  tryPictureAgain(pictureId: string): void {
    if (this.#pictures.get(pictureId) !== "failed") return;
    this.#pictures.set(pictureId, "waiting");
    this.#publish();
    this.#uploadNext();
  }

  /** Whether this device's person can write in a line or an item's title now. They can't where
   *  someone else is writing, nor, once the connection is lost, in words that were already there,
   *  but for a short while in those they were writing then. */
  canWrite(id: string): boolean {
    return !this.#writers.has(id) && !this.#isClosed(id);
  }

  /** Starts writing in a line, or in an item's title, leaving the one written in before. Gives null
   *  when `canWrite` says it can't. */
  write(id: string): Writing | null {
    const { item, line } = this.#state.rows;
    if (!this.canWrite(id) || !(item.has(id) || line.has(id))) return null;
    this.#writing?.stop();
    const writing: Writing = new Writing(
      {
        rows: () => this.#state.rows,
        takes: (id, text) => nameProblem(this.#state.rows, id, text) === null,
        save: (change) => this.#put([change]),
        hold: (lineId) => this.#hold(lineId),
        show: (lineId, text, caret) => this.#show(lineId, text, caret),
        letGo: () => {
          this.#letsGo = true;
          this.#letGo();
        },
        keptAs: (lineId) => this.#outbox.wordsKeptAs(lineId),
        changed: () => this.#publish(),
        left: () => {
          if (this.#writing === writing) this.#writing = null;
          this.#publish();
        },
      },
      id,
    );
    this.#writing = writing;
    this.#publish();
    return writing;
  }

  /** Once the connection is lost, keeps something open for the short while that what `write` gave
   *  stays open, when someone types there and the household isn't told of it yet. */
  keepOpen(id: string): void {
    if (!isLostIn(this.#connection.state)) return;
    this.#keepOpen(id);
    this.#publish();
  }

  /** Tries to connect now, as when someone asks to, or the device is back on a network, unless the
   *  app is out of sight with nothing to send. */
  tryNow(): void {
    if (this.#leftAt !== null && this.#outbox.waiting().count === 0) return;
    this.#connection.tryNow();
  }

  /** Gives up the connection now, as when the device is off every network, instead of once nothing
   *  has been heard for a while. It goes on trying to connect. */
  breakOff(): void {
    this.#connection.breakOff();
  }

  /** Notes whether the app is in sight. Out of it, what's typed is saved at once, and after a moment
   *  with nothing left to send, the connection rests until the app is back. After longer than that,
   *  it always comes back to a new connection, as the device may have cut the old one. */
  setInSight(inSight: boolean): void {
    clearTimeout(this.#restTimer);
    if (inSight) {
      const wasAway = this.#leftAt !== null && Date.now() - this.#leftAt >= restAfter;
      this.#leftAt = null;
      if (wasAway) this.#connection.rest();
      this.#connection.open();
      return;
    }
    this.#leftAt ??= Date.now();
    this.#writing?.save();
    this.#restTimer = setTimeout(() => {
      if (this.#outbox.waiting().count === 0) this.#connection.rest();
      else this.setInSight(false);
    }, restAfter);
  }

  /** Stops for good, once everything is kept. */
  async stop(): Promise<void> {
    this.#stopped = true;
    this.#writing?.leave();
    clearTimeout(this.#restTimer);
    clearTimeout(this.#writersTimer);
    clearTimeout(this.#closeTimer);
    this.#listeners.clear();
    this.#connection.end();
    await this.#storage.close();
  }

  #isOnline(): boolean {
    return this.#connection.state === "open" && this.#welcomed;
  }

  #isClosed(id: string): boolean {
    const isLost = isLostIn(this.#connection.state);
    return isLost && id !== this.#staysOpen && !this.#outbox.isMaking(id);
  }

  #keepOpen(id: string | null): void {
    clearTimeout(this.#closeTimer);
    this.#staysOpen = id;
    if (id === null) return;
    this.#closeTimer = setTimeout(() => {
      this.#staysOpen = null;
      this.#publish();
    }, staysOpenFor);
  }

  #connectionChanged(state: ConnectionState): void {
    const isLost = isLostIn(state);
    if (isLost !== isLostIn(this.#state.connection)) {
      this.#keepOpen(isLost ? (this.#writing?.id ?? null) : null);
    }
    if (state !== "open") {
      this.#welcomed = false;
      this.#caughtUp = false;
      this.#asking = null;
      this.#company = { others: false, own: false };
      this.#writers = new Map();
      this.#held = null;
      this.#outbox.sendAgain();
      this.#writing?.dropped();
    }
    this.#publish();
    if (state === "ended" && !this.#stopped) this.#options.onEnded?.();
  }

  #receive(message: Received): void {
    switch (message.case) {
      case "welcome":
        this.#welcome(message.value);
        return;
      case "updates":
        this.#update(message.value);
        return;
      case "pullReply":
        this.#pulled(message.value);
        return;
      case "pushReply":
        this.#pushed(message.value);
        return;
      case "company": {
        const { others, own } = message.value;
        this.#company = { others, own };
        return;
      }
      case "holds":
        this.#takeHolds(message.value);
        return;
      case "typed":
        this.#takeTyped(message.value);
        return;
      case "liveLimit":
        this.#showsFrom = limitsLiftAt(Date.now());
        return;
    }
  }

  #welcome({ memberId, generation }: Welcome): void {
    if (memberId !== this.memberId) {
      this.#connection.end();
      return;
    }
    if (this.#copy.generation !== generation) this.#startCopy(generation);
    this.#welcomed = true;
    for (const [pictureId, state] of this.#pictures) {
      if (state === "failed") this.#pictures.set(pictureId, "waiting");
    }
    this.#storage.adopt().then((adopted) => {
      if (adopted.changes.length === 0) return;
      this.#restoreUnsent(adopted);
      this.#publish();
      this.#next();
      this.#uploadNext();
    });
    this.#publish();
    this.#next();
    this.#uploadNext();
  }

  #update({ after, changed }: Updates): void {
    if (!changed) return;
    if (this.#caughtUp && this.#copy.cursor >= Number(after)) {
      this.#take(changed, "");
      this.#caughtUp = changed.done;
      this.#outbox.caughtUp(this.#copy.cursor);
      this.#publish();
    } else {
      this.#caughtUp = false;
    }
    this.#next();
  }

  #pulled(reply: PullReply): void {
    const asked = this.#asking;
    this.#asking = null;
    if (asked?.for !== "pull") return;
    if (asked.spaceId === "" && Number(reply.cursor) < asked.cursor) {
      this.#startCopy(this.#copy.generation);
    } else {
      this.#take(reply, asked.spaceId);
      if (asked.spaceId === "") this.#caughtUp = reply.done;
      this.#outbox.caughtUp(this.#copy.cursor);
    }
    this.#publish();
    this.#next();
  }

  #pushed(reply: PushReply): void {
    this.#asking = null;
    const shown = this.#outbox.pictures();
    const { forget, refused } = this.#outbox.answered(reply);
    this.#storage.forgetChanges(forget);
    const unanswered = this.#outbox.pictures();
    for (const pictureId of shown.keys()) {
      if (!unanswered.has(pictureId)) this.#forgetPicture(pictureId);
    }
    this.#outbox.caughtUp(this.#copy.cursor);
    this.#publish();
    for (const each of refused) this.#options.onRefused?.(each);
    this.#next();
  }

  #next(): void {
    if (!this.#isOnline() || this.#asking) return;
    const [spaceId] = this.#copy.spacesToPull;
    if (!this.#caughtUp) {
      this.#pull("", this.#copy.cursor);
      return;
    }
    const changes = this.#outbox.take((change) => this.#isReady(change));
    if (changes.length > 0) {
      this.#asking = { for: "push" };
      this.#connection.send({ case: "push", value: { changes } });
    } else if (spaceId !== undefined) {
      const { cursor } = this.#inSpace;
      this.#pull(spaceId, this.#inSpace.spaceId === spaceId ? cursor : 0);
    }
    this.#letGo();
    this.#writing?.hold();
  }

  #pull(spaceId: string, cursor: number): void {
    this.#asking = { for: "pull", spaceId, cursor };
    this.#connection.send({ case: "pull", value: { spaceId, cursor: BigInt(cursor) } });
  }

  #startCopy(generation: string): void {
    this.#copy = emptyCopy(generation);
    this.#known = noRows;
    this.#seqs.clear();
    this.#inSpace = { spaceId: "", cursor: 0 };
    this.#caughtUp = false;
    this.#storage.startCopy(generation);
  }

  #take({ rows, cursor, done }: PullReply, spaceId: string): void {
    const editor = new RowsEditor(this.#known);
    const kept: KeptRow[] = [];
    const spacesToPull = new Set(this.#copy.spacesToPull);
    let { lacksRows } = this.#copy;
    for (const row of rows) {
      const key = keyOf(row.row);
      const seq = Number(row.seq);
      if (key === null) lacksRows ||= row.row.case === undefined;
      if (key === null || (this.#seqs.get(key) ?? -1) > seq) continue;
      if (spaceId === "" && this.#cameIntoSight(row.row)) spacesToPull.add(row.row.value.id);
      if (row.row.case === "gone")
        this.#options.onGone?.(row.row.value.id, row.row.value.deletedBy);
      const lost = editor.take(row.row).filter((each) => each !== key);
      const encoded = row.row.case === "gone" ? null : toBinary(RowSchema, row);
      kept.push({ key, seq, row: encoded });
      for (const each of lost) kept.push({ key: each, seq, row: null });
      for (const each of [key, ...lost]) this.#seqs.set(each, seq);
    }
    this.#known = editor.rows;
    if (spaceId !== "") {
      this.#inSpace = { spaceId: done ? "" : spaceId, cursor: Number(cursor) };
      if (done) spacesToPull.delete(spaceId);
    }
    const from = this.#copy.cursor;
    this.#copy = {
      ...this.#copy,
      cursor: spaceId === "" ? Math.max(from, Number(cursor)) : from,
      complete: this.#copy.complete || (spaceId === "" && done),
      lacksRows,
      spacesToPull: [...spacesToPull].filter((id) => this.#known.item.has(id)),
    };
    this.#storage.keepCopy(this.#copy, from, kept);
  }

  #cameIntoSight(row: Row["row"]): row is Extract<Row["row"], { case: "item" }> {
    if (row.case !== "item" || !row.value.space || this.#known.item.has(row.value.id)) return false;
    const { ownerId, sharedSeq } = row.value.space;
    const { complete, cursor } = this.#copy;
    if (ownerId === this.memberId || sharedSeq === 0n) return false;
    return complete || (cursor > 0 && Number(sharedSeq) > cursor);
  }

  #put(changes: readonly ChangeValue[]): void {
    for (const { case: kind, value } of changes) {
      if (kind === "delete") this.#deleted.set(value.id, rowsWithin(this.#state.rows, value.id));
    }
    this.#keepDifference(this.#outbox.add(changes, Date.now()));
    const shown = this.#outbox.pictures();
    for (const pictureId of [...this.#pictures.keys()]) {
      if (shown.has(pictureId)) continue;
      this.#neverMade.set(pictureId, this.pictureFiles(pictureId));
      this.#forgetPicture(pictureId);
    }
    for (const pictureId of shown.keys()) this.#bringBackPicture(pictureId);
    this.#publish();
    this.#next();
    this.#uploadNext();
  }

  #keepDifference({ keep, forget }: KeptDifference): void {
    if (forget.length > 0) this.#storage.forgetChanges(forget);
    if (keep.length === 0) return;
    this.#storage.keepChanges(
      keep.map(({ change, order }) => ({
        changeId: change.changeId,
        order,
        change: toBinary(ChangeSchema, change),
      })),
    );
  }

  #restoreUnsent(kept: Unsent): void {
    const changes = kept.changes.map(({ change, order }) => ({
      change: fromBinary(ChangeSchema, change),
      order,
    }));
    const uploaded = new Map(kept.pictures.map((each) => [each.pictureId, each.uploaded]));
    for (const {
      change: { change },
    } of changes) {
      if (change.case !== "lineCreate" || !change.value.picture) continue;
      const { pictureId } = change.value.picture;
      this.#pictures.set(pictureId, uploaded.get(pictureId) ? "sent" : "waiting");
    }
    this.#outbox.restore(changes, (change) => !this.#isReady(change));
  }

  #changesClosedWords(change: ChangeValue): boolean {
    if (change.case === "lineSetText") return this.#isClosed(change.value.lineId);
    return change.case === "itemSetTitle" && this.#isClosed(change.value.itemId);
  }

  #sayingWhatItReplaces(change: ChangeValue): ChangeValue {
    const { item, line } = this.#state.rows;
    if (change.case === "lineSetText") {
      const { lineId, was = line.get(lineId)?.text } = change.value;
      const keptAsId = change.value.keptAsId || this.#outbox.wordsKeptAs(lineId) || newId();
      return {
        ...change,
        value: { ...change.value, ...(was === undefined ? {} : { was, keptAsId }) },
      };
    }
    if (change.case === "itemSetTitle") {
      const { itemId, was = item.get(itemId)?.title } = change.value;
      const keptAsId = change.value.keptAsId || this.#outbox.wordsKeptAs(itemId) || newId();
      return {
        ...change,
        value: { ...change.value, ...(was === undefined ? {} : { was, keptAsId }) },
      };
    }
    return change;
  }

  #isReady(change: ChangeValue): boolean {
    if (change.case !== "lineCreate" || !change.value.picture) return true;
    const state = this.#pictures.get(change.value.picture.pictureId);
    return state === undefined || state === "sent";
  }

  async #uploadNext(): Promise<void> {
    if (!this.#isOnline() || [...this.#pictures.values()].includes("sending")) return;
    const [pictureId] = [...this.#pictures].find(([, state]) => state === "waiting") ?? [];
    if (pictureId === undefined) return;
    this.#pictures.set(pictureId, "sending");
    this.#publish();
    const files = await this.pictureFiles(pictureId);
    const answer = files && (await this.#options.uploadPicture(files).catch(() => "unreachable"));
    const has = files !== null && answer === null;
    if (this.#pictures.has(pictureId)) {
      this.#pictures.set(pictureId, has ? "sent" : this.#isOnline() ? "failed" : "waiting");
      if (has) this.#storage.keepPicture({ ...files, uploaded: true });
      this.#publish();
      if (answer !== null && typeof answer === "object") {
        this.#options.onPictureRefused?.(answer.refused);
      }
    }
    this.#next();
    this.#uploadNext();
  }

  #bringBackPicture(pictureId: string): void {
    const kept = this.#neverMade.get(pictureId);
    if (!kept || !this.#neverMade.delete(pictureId)) return;
    this.#pictures.set(pictureId, "waiting");
    kept.then((files) => {
      if (!files || !this.#pictures.has(pictureId)) return;
      this.#files.set(pictureId, files);
      this.#storage.keepPicture({ ...files, uploaded: false });
    });
  }

  #forgetPicture(pictureId: string): void {
    this.#files.delete(pictureId);
    if (this.#pictures.delete(pictureId)) this.#storage.forgetPicture(pictureId);
  }

  #canHold(lineId: string): boolean {
    if (!this.#isOnline() || this.#writers.has(lineId)) return false;
    if (this.#outbox.hasUnsentMaking(lineId)) return false;
    return this.#held === null || this.#held === lineId || !this.#outbox.hasUnsent(this.#held);
  }

  #hold(lineId: string): boolean {
    if (!this.#canHold(lineId)) return false;
    this.#held = lineId;
    this.#letsGo = false;
    return this.#connection.send({ case: "hold", value: { lineId } });
  }

  #show(lineId: string, text: string, caret: number): boolean {
    if (!this.#canHold(lineId) || Date.now() < this.#showsFrom) return false;
    const { item, line } = this.#state.rows;
    const spaceId = (item.get(lineId) ?? line.get(lineId))?.spaceId ?? "";
    const isShared = item.get(spaceId)?.space?.shared === true;
    if (!this.#company.own && !(this.#company.others && isShared)) return false;
    this.#held = lineId;
    this.#letsGo = false;
    return this.#connection.send({ case: "typing", value: { lineId, text, caret } });
  }

  #letGo(): void {
    if (!this.#letsGo || this.#held === null || this.#outbox.hasUnsent(this.#held)) return;
    this.#held = null;
    this.#letsGo = false;
    this.#connection.send({ case: "letGo", value: {} });
  }

  #takeHolds({ lines }: Holds): void {
    const now = Date.now();
    this.#setWriters(
      new Map(
        lines.map(({ lineId, memberId, freeIn }) => {
          const before = this.#writers.get(lineId);
          const typed = before?.memberId === memberId ? before.typed : null;
          return [lineId, { memberId, typed, until: now + freeIn }];
        }),
      ),
    );
  }

  #takeTyped({ lineId, memberId, text, caret }: Typed): void {
    const until = Date.now() + holdLifetime;
    const writer = { memberId, typed: { text, caret }, until };
    this.#setWriters(new Map(this.#writers).set(lineId, writer));
  }

  #setWriters(writers: Map<string, HeldLine>): void {
    const freed = [...this.#writers.keys()].some((lineId) => !writers.has(lineId));
    this.#writers = writers;
    clearTimeout(this.#writersTimer);
    if (writers.size > 0) {
      const next = Math.min(...[...writers.values()].map(({ until }) => until));
      this.#writersTimer = setTimeout(
        () => {
          const now = Date.now();
          this.#setWriters(new Map([...this.#writers].filter(([, { until }]) => until > now)));
        },
        Math.max(0, next - Date.now()),
      );
    }
    if (freed) this.#outbox.tryHeld();
    if (this.#writing && writers.has(this.#writing.id)) this.#writing.lost();
    this.#publish();
    if (freed) this.#next();
  }

  #publish(changed: Partial<SyncState> = {}): void {
    const writing = this.#writing;
    this.#state = {
      ...this.#state,
      complete: this.#copy.complete,
      connection: this.#connection.state,
      rows: foresee(this.#known, this.#outbox.foreseen(), this.memberId, this.#deleted),
      waiting: this.#outbox.waiting(),
      writers: this.#writers,
      pictures: new Map(this.#pictures),
      writing: writing && { id: writing.id, text: writing.text },
      staysOpen: this.#staysOpen,
      ...changed,
    };
    writing?.refresh();
    for (const listener of [...this.#listeners]) listener();
  }
}

function isLostIn(state: ConnectionState): boolean {
  return state !== "open" && state !== "opening";
}
