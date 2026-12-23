import { create, fromBinary, type MessageInitShape, toBinary } from "@bufbuild/protobuf";
import { timestampFromMs, timestampMs } from "@bufbuild/protobuf/wkt";
import {
  addDays,
  afterPlan,
  type Box,
  budgetDraftNameProblem,
  budgetKindName,
  budgetRule,
  byPosition,
  calendarPageOf,
  canBePaidByHand,
  changesBackTo,
  type DayClock,
  type DayShowing,
  dayPageId,
  daysBetween,
  daysShowing,
  defaultSpaceColour,
  dueDateFrom,
  type EventTime,
  encodeSamples,
  eventTimeFields,
  formatRepeat,
  freeSpaceName,
  guidesNamed,
  hasDueDate,
  imageStickerSize,
  isId,
  isSpaceColour,
  itemPageId,
  itemTitleProblem,
  latestStatements,
  layOutDayPage,
  limitImageCaption,
  minutesOf,
  monthPageSize,
  nameClashProblem,
  newId,
  noteHeadRoom,
  noteTitleProblem,
  type OnCalendar,
  orderBetween,
  type PageGuides,
  type PageSize,
  type PlacedSticker,
  pageMargin,
  pageSizeFor,
  planCalendarStickers,
  positionAtEnd,
  positionsInOrder,
  type RepeatFrom,
  type RepeatRule,
  type SpaceColour,
  type SpotLimits,
  type StrokeSamples,
  signedOutCloseCode,
  spaceNameProblem,
  takesCalendarStickers,
  timeOfDay,
  weekPageSize,
} from "@foyer/shared";
import {
  type BudgetDraft,
  type BudgetDraftChange,
  BudgetDraftChangeKind,
  BudgetDraftChangeSchema,
  BudgetDraftSchema,
  BudgetDraftTarget,
  BudgetPlanSchema,
  type BudgetVersion,
  type DraftChange,
  type DraftChangeSchema,
} from "@foyer/shared/gen/foyer/budget/v1/budget_pb";
import type {
  GoogleConnection,
  OtherCalendar,
  OtherEvent,
} from "@foyer/shared/gen/foyer/calendar/v1/calendar_pb";
import { type DebtStatement, DebtStatementSchema } from "@foyer/shared/gen/foyer/debt/v1/debt_pb";
import {
  type Input,
  type Stroke,
  type StrokeAdd,
  StrokeSchema,
  type Tool,
} from "@foyer/shared/gen/foyer/ink/v1/ink_pb";
import {
  type BudgetKind,
  type Item,
  ItemKind,
  ItemSchema,
  RepeatFrom as RepeatFromKind,
} from "@foyer/shared/gen/foyer/item/v1/item_pb";
import { type ListLine, ListLineSchema } from "@foyer/shared/gen/foyer/lists/v1/lists_pb";
import type { Member } from "@foyer/shared/gen/foyer/member/v1/member_pb";
import { type Page, PageKind, PageSchema } from "@foyer/shared/gen/foyer/page/v1/page_pb";
import { type Space, SpaceKind, SpaceSchema } from "@foyer/shared/gen/foyer/space/v1/space_pb";
import {
  type Sticker,
  StickerKind,
  StickerSchema,
} from "@foyer/shared/gen/foyer/sticker/v1/sticker_pb";
import {
  type Change,
  ChangeSchema,
  DeviceMessageSchema,
  HouseholdMessageSchema,
  type PullReply,
  type Row,
  RowKind,
  RowSchema,
} from "@foyer/shared/gen/foyer/sync/v1/sync_pb";
import { type Completion, CompletionSchema } from "@foyer/shared/gen/foyer/task/v1/task_pb";
import {
  type TextBlock,
  TextBlockSchema,
  type TextGroup,
  TextGroupSchema,
} from "@foyer/shared/gen/foyer/text/v1/text_pb";
import { dueOncePaidByHand } from "../budget/budget-item";
import { type BudgetPlanNow, layDraft } from "../budget/drafts";
import { movesItsItem } from "../calendar/moving-to-day";
import { boundsOf } from "../ink/stroke-outline";
import { guidesBefore, notebookPages, pagesOfNote, titleOf } from "../notebook/notes";
import { localToday, minutesIntoLocalDay, momentInLocalDay } from "../page/calendar-date";
import type { Point } from "../page/sheet-camera";
import { keepOnPage, spotOnPage, stickerSize } from "../page/sticker-layout";
import {
  type DocumentChange,
  documentChanges,
  documentEntries,
  type WaitingTask,
  wordsAsLines,
} from "../tasks/document";
import { currentOccurrence, firstDateOf, repeatFromKind, tickOf } from "../tasks/repeats";
import { itemsUnder } from "../tasks/task-lists";
import { type BlockChange, blockChanges, markdownOf } from "../text/line-blocks";
import type { Line } from "../text/lines";
import { blocksIn, groupsOn } from "../text/text-groups";
import { estimateTextHeight, type TextHeight } from "../text/text-height";
import { keptPages } from "./kept-pages";

/** What happens to the items under a task when it's deleted: they're deleted too, they move up to
 *  its own parent, or to the top of its space. */
export type ItemsUnderDeleted = "delete" | "move-up" | "to-top";

/** What a task is added with besides its title: a date, and on it a time in minutes after midnight
 *  and how it repeats, and the words its document starts with, a line of text for each line. */
export type AddedTask = {
  date?: string;
  time?: number | null;
  words?: string;
  repeat?: { rule: RepeatRule | null; from: RepeatFrom };
};

/** A budget item as the capture adds it: its kind, amount in minor units, how often it comes, its
 *  due date, empty for a Budget, and whether it's paid by hand. `words` start its document,
 *  `position` places it among its kind's lines, and a Debt's `statement` sets its balance. */
export type AddedBudgetItem = {
  budgetKind: BudgetKind;
  amount: bigint;
  repeat: RepeatRule;
  date: string;
  paidByHand: boolean;
  words?: string;
  position?: string;
  statement?: { on: string; balance: bigint; rate?: number };
};

/** Where an item lies: its space, the item it's under, or empty at the top of its space, and its
 *  position among those beside it. */
export type ItemPlace = { spaceId: string; parentId: string; position: string };

/** An item made to be stuck on a page as it's made: a task or a note, or an event at its time,
 *  titled and in a space. */
export type MadeOnPage =
  | { kind: "task" | "note"; spaceId: string; title: string }
  | { kind: "event"; spaceId: string; title: string; time: EventTime };

/** A change typing makes to a space's list: to one of its lines of text, or to one of its items'
 *  titles or places. A place is a parent, empty for the top of the list, and a position among the
 *  lines and items under it. */
export type ListEdit =
  | {
      kind: "addLine";
      lineId: string;
      parentId: string;
      position: string;
      markdown: string;
      /** The section of the Budget space's list a line at its top goes in. */
      budgetKind?: BudgetKind;
    }
  | { kind: "editLine"; lineId: string; markdown: string }
  | { kind: "moveLine"; lineId: string; parentId: string; position: string }
  | { kind: "deleteLine"; lineId: string }
  | { kind: "lineToTask"; lineId: string; title: string }
  | { kind: "taskToLine"; itemId: string; markdown: string }
  | { kind: "addTask"; itemId: string; parentId: string; position: string; title: string }
  | { kind: "retitle"; itemId: string; title: string }
  | { kind: "placeItem"; itemId: string; parentId: string; position: string }
  | { kind: "deleteItem"; itemId: string };

import { LiveLane } from "./live-lane";

/** The household's Budget space, its budget items, the lines of its list and its Debts'
 *  statements, its drafts, open and made the plan, with their changes, and its earlier plans, each
 *  by id. */
export type BudgetState = {
  space: Space;
  items: ReadonlyMap<string, Item>;
  listLines: ReadonlyMap<string, ListLine>;
  debtStatements: ReadonlyMap<string, DebtStatement>;
  drafts: ReadonlyMap<string, BudgetDraft>;
  draftChanges: ReadonlyMap<string, BudgetDraftChange>;
  versions: ReadonlyMap<string, BudgetVersion>;
};

/** What a draft does to one item or line, as `DraftChange` says, for any draft. */
export type DraftChangeInit = Omit<
  MessageInitShape<typeof DraftChangeSchema>,
  "draftId" | "$typeName"
>;

/** Where the device stands with the household. It's `frozen` once it has everything from a household
 *  that takes no changes. It stops connecting once `signed-out`, when the session has ended, and
 *  once `another-member`, as after someone else signed in on the same browser. */
export type SyncStatus =
  | "connecting"
  | "catching-up"
  | "up-to-date"
  | "frozen"
  | "offline"
  | "signed-out"
  | "another-member";

/** What the device knows of the household, with its own changes applied before they're saved. */
export type SyncState = {
  /** Up to date once the device has everything the household has, and the changes kept from
   *  before it launched are back. */
  status: SyncStatus;
  /** Why the household takes no changes, as a sentence, or null while it does. What the member adds
   *  stays on the device. */
  whyFrozen: string | null;
  members: Member[];
  /** The spaces the member sees that aren't archived, which every list and picker shows: their
   *  Inbox, their personal spaces, then the shared ones, each kind in the order they were made. */
  spaces: Space[];
  /** The household's Budget space with its items, list lines and Debts' statements, or null until
   *  it arrives. `spaces`, `listLines` and `debtStatements` leave it out. Its items and their ticks
   *  are also kept with the others, for the bills that Today and the calendar show. */
  budget: BudgetState | null;
  /** The archived spaces the member sees, in the same order. Their items, pages and stickers are
   *  kept, read-only, until they're restored. */
  archivedSpaces: Space[];
  /** The pages the member sees that have been created, by id. A page is created when something is
   *  first put on it, so a page that isn't here is empty. */
  pages: ReadonlyMap<string, Page>;
  /** The tasks, events and notes the member sees, by id. */
  items: ReadonlyMap<string, Item>;
  /** The stickers on the pages the member sees, by id, including those whose item they can't see,
   *  which are drawn with their contents hidden. */
  stickers: ReadonlyMap<string, Sticker>;
  /** The completions of the tasks the member sees, by id: one each time a task was ticked. */
  completions: ReadonlyMap<string, Completion>;
  /** The statements of Debts outside the Budget space, by id, which say what each owed on a day:
   *  none while budget items live only there. The Budget's are in `budget`. */
  debtStatements: ReadonlyMap<string, DebtStatement>;
  /** The lines of text in the lists of the spaces the member sees, between their items, by id. */
  listLines: ReadonlyMap<string, ListLine>;
  /** The text groups on the pages the member sees, by id. */
  textGroups: ReadonlyMap<string, TextGroup>;
  /** The blocks of those text groups, by id. */
  textBlocks: ReadonlyMap<string, TextBlock>;
  /** The strokes on the pages whose ink the device has pulled, by id. */
  strokes: ReadonlyMap<string, Stroke>;
  /** The pages whose ink the device keeps between launches and has pulled, which it can open
   *  without a connection, or null on a device that keeps no ink between launches, or that hasn't
   *  read what it kept yet. */
  inkHeld: ReadonlySet<string> | null;
  /** The member's connection to their Google account, or null when they aren't connected. */
  googleConnection: GoogleConnection | null;
  /** The calendars from the member's Google account that they show on their Calendar, by id. */
  otherCalendars: ReadonlyMap<string, OtherCalendar>;
  /** The events of those calendars, by id, painted on the member's Calendar and never changed. */
  otherEvents: ReadonlyMap<string, OtherEvent>;
  /** The files of the pictures the member stuck on pages from this device since it launched, and
   *  of those stuck before that it hasn't sent yet, by image id. Only this device shows a picture
   *  that's still waiting to be sent. */
  picturesHere: ReadonlyMap<string, PictureHere>;
  /** How many changes the household hasn't saved yet. */
  unsaved: number;
  /** A sentence for each change the household refused, which the device undid. */
  problems: string[];
};

/** The archived space an item is in, or undefined when its space isn't archived. Such an item can
 *  only be looked at until its space is restored. */
export function archivedSpaceOf(
  state: Pick<SyncState, "archivedSpaces">,
  item: { spaceId: string },
): Space | undefined {
  return state.archivedSpaces.find(({ id }) => id === item.spaceId);
}

/** A connection to the household that a `Connect` opened. */
export type Connection = { send(data: Uint8Array | string): void; close(): void };

/** What a connection reports: that it opened, each message, and that it closed, with its code. */
export type ConnectionEvents = {
  opened(): void;
  received(data: Uint8Array | string): void;
  closed(code: number): void;
};

/** Opens a connection to the household's sync address, carrying the device's session. */
export type Connect = (events: ConnectionEvents) => Connection;

/** How often a connected device says it's still there. */
export const keepAliveInterval = 30_000;

/** How long a connection may stay silent before the device gives up on it and connects again. */
export const silenceLimit = 75_000;

/** The longest wait between attempts to connect again. */
export const longestReconnectDelay = 30_000;

/** At most this many changes go in one push, unless one action alone has more: it goes whole, in
 *  a push of its own. An action is never split between pushes. */
export const pushChangeLimit = 10;

/** At most this many strokes go in one erase: erasing more takes several, in one action. */
export const eraseLimit = 1_000;

/** A change the member made that the household hasn't saved yet, encoded as it's sent, with what
 *  it does in words for saying it couldn't be saved. */
export type KeptChange = { changeId: string; encoded: Uint8Array; describe: string };

/** Where a device keeps its member's unsent changes between launches, if anywhere. */
export type UnsentChanges = {
  /** The changes kept, in the order they were made. */
  load(): Promise<KeptChange[]>;
  /** Keeps changes after those already kept. */
  keep(changes: KeptChange[]): void;
  /** Forgets changes the household committed or refused. */
  forget(changeIds: string[]): void;
};

/** Where a device keeps the household's spaces between launches, to show them before it has
 *  caught up, such as for the capture to add to while offline. */
export type KeptSpaces = {
  /** The spaces kept when the device last caught up. */
  load(): Promise<Space[]>;
  /** Keeps the spaces the household has sent, archived ones too, in place of those kept. */
  keep(spaces: Space[]): void;
};

/** A row a device keeps, by its kind and id, with the page a stroke is on. */
export type KeptRow = { kind: string; id: string; pageId: string | null; row: Row };

/** What a device kept of the household when it last ran. */
export type KeptHousehold = {
  /** Each row as it was last received. */
  rows: Row[];
  /** Where the device had caught up to: with the household under "", and with each page's ink
   *  under the page's id. */
  cursors: ReadonlyMap<string, bigint>;
  /** When each page was last opened on the device, in milliseconds since 1970. */
  opened: ReadonlyMap<string, number>;
  /** The household's generation the rows came from, empty if none. */
  generation: string;
};

/** Where a device keeps what the household sends it between launches, with the ink of the pages it
 *  keeps (`keptPages`). Writes are kept in the order they're made. */
export type HouseholdStore = {
  /** What was kept when the device last ran. */
  load(): Promise<KeptHousehold>;
  /** Keeps a row in place of the one with the same kind and id. */
  keepRow(row: KeptRow): void;
  /** Forgets a deleted row. */
  forgetRow(kind: string, id: string): void;
  /** Keeps where the device has caught up to: with the household when `pageId` is empty, as in a
   *  pull, or else with the page's ink. */
  keepCursor(pageId: string, cursor: bigint): void;
  /** Keeps when a page was last opened on the device, in milliseconds since 1970. */
  keepOpened(pageId: string, at: number): void;
  /** Forgets the strokes, ink cursor and opening time of pages whose ink isn't kept any more. */
  forgetPages(pageIds: readonly string[]): void;
  /** Forgets every row and cursor, after the household was restored, and keeps the generation
   *  that what the device receives from now on comes from. */
  startOver(generation: string): void;
};

/** A picture picked on the device, shrunk into the two JPEGs the household keeps of it, with its
 *  shape in pixels. */
export type PickedPicture = {
  picture: Uint8Array;
  thumbnail: Uint8Array;
  width: number;
  height: number;
};

/** A picture's files that the device holds for a page until the household has them. */
export type HeldPicture = PickedPicture & { imageId: string; pageId: string };

/** A picture's files on the device, with whether they still wait to be sent. */
export type PictureHere = HeldPicture & { waiting: boolean };

/** Where a device keeps the files of the pictures it hasn't sent between launches, if anywhere. */
export type UnsentPictures = {
  /** The pictures kept. */
  load(): Promise<HeldPicture[]>;
  /** Keeps a picture's files. */
  keep(picture: HeldPicture): void;
  /** Forgets pictures the household has, or refused. */
  forget(imageIds: string[]): void;
};

/** What sending a picture's files came to: sent, not sent, as when the connection dropped, which
 *  is tried again, or refused, with the household's reason. */
export type Uploaded = "sent" | "not-sent" | { refused: string };

/** Sends a picture's files to the household. */
export type Upload = (picture: HeldPicture) => Promise<Uploaded>;

/** Where the iPad keeps the files of the pictures on the pages it keeps. */
export type KeptPictures = {
  /** Keeps the files of these pictures, by image id with the page each is on, fetching those it
   *  lacks while `connected`, and forgets the rest. */
  keepOnly(pictures: ReadonlyMap<string, string>, connected: boolean): void;
};

type Pending = { change: Change; describe: string; pushId?: string };

function itemPagesMadeBy(changes: readonly Change[]): string[] {
  return changes.flatMap(({ change }) =>
    change.case === "itemCreate" ? [itemPageId(change.value.itemId)] : [],
  );
}

const stickingPicture = "sticking a picture on a page";

function nextPush(unsent: Pending[]): Pending[] {
  const actionAt = (index: number) => unsent[index]?.change.actionId || undefined;
  let end = Math.min(unsent.length, pushChangeLimit);
  const split = actionAt(end);
  while (split && end > 0 && actionAt(end - 1) === split) end--;
  if (end > 0) return unsent.slice(0, end);
  const first = actionAt(0);
  end = 1;
  while (first && actionAt(end) === first) end++;
  return unsent.slice(0, end);
}

/** Keeps a device in step with the household, in memory and in its store if any: catches up when
 *  it connects, applies what others change, and shows the member's changes at once until saved or
 *  refused. Connects again after a drop, waiting longer each time, until its `SyncStatus` stops it. */
export class HouseholdSync {
  /** Which page the device is on and where it's pointing, and who else is there. */
  readonly live = new LiveLane((message) => this.#send(message));

  readonly #memberId: string;
  readonly #connect: Connect;
  readonly #today: () => string;
  readonly #textHeight: TextHeight;
  readonly #unsent: UnsentChanges | undefined;
  readonly #keptSpaces: KeptSpaces | undefined;
  #spacesBefore = new Map<string, Space>();
  #spacesKept = "";
  #caughtUp = false;
  readonly #store: HouseholdStore | undefined;
  #restored: "not-yet" | "restoring" | "done";
  readonly #listeners = new Set<() => void>();
  readonly #members = new Map<string, { seq: bigint; member: Member }>();
  readonly #spaces = new Map<string, { seq: bigint; space: Space }>();
  readonly #pages = new Map<string, { seq: bigint; page: Page }>();
  readonly #items = new Map<string, { seq: bigint; item: Item }>();
  readonly #stickers = new Map<string, { seq: bigint; sticker: Sticker }>();
  readonly #completions = new Map<string, { seq: bigint; completion: Completion }>();
  readonly #debtStatements = new Map<string, { seq: bigint; statement: DebtStatement }>();
  readonly #budgetDrafts = new Map<string, { seq: bigint; draft: BudgetDraft }>();
  readonly #budgetDraftChanges = new Map<string, { seq: bigint; change: BudgetDraftChange }>();
  readonly #budgetVersions = new Map<string, { seq: bigint; version: BudgetVersion }>();
  readonly #listLines = new Map<string, { seq: bigint; line: ListLine }>();
  readonly #googleConnections = new Map<string, { seq: bigint; connection: GoogleConnection }>();
  readonly #otherCalendars = new Map<string, { seq: bigint; calendar: OtherCalendar }>();
  readonly #otherEvents = new Map<string, { seq: bigint; event: OtherEvent }>();
  readonly #textGroups = new Map<string, { seq: bigint; group: TextGroup }>();
  readonly #textBlocks = new Map<string, { seq: bigint; block: TextBlock }>();
  readonly #strokes = new Map<string, { seq: bigint; stroke: Stroke }>();
  readonly #inkCursors = new Map<string, bigint>();
  #shownPage: string | null = null;
  readonly #alsoShown = new Map<string, number>();
  #keptPages = new Set<string>();
  readonly #opened = new Map<string, number>();
  #inkQueue: string[] = [];
  #inkPulling: string | null = null;
  readonly #inkCaughtUp = new Set<string>();
  readonly #rowsOfKind = {
    member: this.#members,
    space: this.#spaces,
    page: this.#pages,
    item: this.#items,
    sticker: this.#stickers,
    completion: this.#completions,
    debtStatement: this.#debtStatements,
    budgetDraft: this.#budgetDrafts,
    budgetDraftChange: this.#budgetDraftChanges,
    budgetVersion: this.#budgetVersions,
    listLine: this.#listLines,
    googleConnection: this.#googleConnections,
    otherCalendar: this.#otherCalendars,
    otherEvent: this.#otherEvents,
    textGroup: this.#textGroups,
    textBlock: this.#textBlocks,
    stroke: this.#strokes,
  };
  readonly #deleted = new Map<string, bigint>();
  readonly #freshNotes = new Map<string, { spaceId: string }>();
  readonly #freshGuides = new Map<string, PageGuides>();
  readonly #unsentPictures: UnsentPictures | undefined;
  readonly #upload: Upload | undefined;
  readonly #keptPictures: KeptPictures | undefined;
  #keptPicturesOf = "";
  readonly #picturesHere = new Map<string, PictureHere>();
  readonly #uploaded = new Set<string>();
  #uploading: string | null = null;
  #uploadAttempts = 0;
  #uploadTimer: ReturnType<typeof setTimeout> | undefined;
  readonly #imageSizes = new Map<string, PageSize>();
  #pending: Pending[] = [];
  #problems: string[] = [];
  #cursor = 0n;
  #generation = "";
  #status: SyncStatus = "offline";
  #whyFrozen: string | null = null;
  #state: SyncState;
  #connection: Connection | null = null;
  #stopped = true;
  #attempts = 0;
  #lastHeard = 0;
  #reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  #keepAliveTimer: ReturnType<typeof setInterval> | undefined;

  /** `today` gives the device's date, by default from its clock. `unsent` keeps unsent changes
   *  between launches, sent first once started, and `store` what the household sends, which the
   *  device starts from and catches up from. `keptSpaces` shows spaces until it has caught up. */
  constructor(options: {
    memberId: string;
    connect: Connect;
    today?: () => string;
    /** How tall typed text is, by default estimated, for placing stickers below it. */
    textHeight?: TextHeight;
    unsent?: UnsentChanges;
    store?: HouseholdStore;
    keptSpaces?: KeptSpaces;
    /** Sends the files of the pictures stuck on pages, before their stickers. */
    upload?: Upload;
    /** Keeps the files of the pictures stuck on pages until they're sent. */
    unsentPictures?: UnsentPictures;
    /** Keeps the files of the pictures on the pages the device keeps. */
    keptPictures?: KeptPictures;
  }) {
    this.#memberId = options.memberId;
    this.#connect = options.connect;
    this.#today = options.today ?? (() => localToday());
    this.#textHeight = options.textHeight ?? estimateTextHeight;
    this.#unsent = options.unsent;
    this.#store = options.store;
    this.#keptSpaces = options.keptSpaces;
    this.#upload = options.upload;
    this.#unsentPictures = options.unsentPictures;
    this.#keptPictures = options.keptPictures;
    const keeps = options.unsent || options.store || options.keptSpaces || options.unsentPictures;
    this.#restored = keeps ? "not-yet" : "done";
    this.#state = this.#currentState();
  }

  /** Connects, and keeps connecting again until stopped or signed out. With a store, it first
   *  reads what it kept. */
  start(): void {
    if (!this.#stopped) return;
    this.#stopped = false;
    this.#restore();
    if (this.#store && this.#restored !== "done") {
      this.#status = "connecting";
      this.#changed();
      return;
    }
    this.#open();
  }

  #restore(): void {
    if (this.#restored !== "not-yet") return;
    this.#restored = "restoring";
    const unsent = this.#unsent?.load().catch(() => []) ?? Promise.resolve([]);
    const kept = this.#store?.load().catch(() => null) ?? Promise.resolve(null);
    const spaces = this.#keptSpaces?.load().catch(() => []) ?? Promise.resolve([]);
    const pictures = this.#unsentPictures?.load().catch(() => []) ?? Promise.resolve([]);
    Promise.all([unsent, kept, spaces, pictures]).then(([changes, household, before, held]) => {
      if (household) this.#restoreHousehold(household);
      if (!this.#caughtUp) this.#spacesBefore = new Map(before.map((space) => [space.id, space]));
      for (const picture of held) this.#holdPicture(picture);
      this.#restoreUnsent(changes);
      this.#settlePictures();
      this.#restored = "done";
      if (this.#store && !this.#stopped && !this.#connection) this.#open();
      this.#pushUnsent();
      this.#changed();
    });
  }

  #restoreUnsent(kept: KeptChange[]): void {
    const making = new Set(this.#pending.map(({ change }) => change.changeId));
    const restored: Pending[] = [];
    const unreadable: string[] = [];
    for (const { changeId, encoded, describe } of kept) {
      if (making.has(changeId)) continue;
      try {
        restored.push({ change: fromBinary(ChangeSchema, encoded), describe });
      } catch {
        unreadable.push(changeId);
      }
    }
    if (unreadable.length > 0) this.#unsent?.forget(unreadable);
    this.#pending = [...restored, ...this.#pending];
  }

  #restoreHousehold({ rows, cursors, opened, generation }: KeptHousehold): void {
    this.#generation = generation;
    this.#apply(rows, "store");
    for (const [pageId, cursor] of cursors) {
      if (pageId === "") this.#cursor = cursor;
      else this.#inkCursors.set(pageId, cursor);
    }
    for (const [pageId, at] of opened) if (!this.#opened.has(pageId)) this.#opened.set(pageId, at);
    this.#updateKeptPages();
  }

  /** Closes the connection and stops connecting again. */
  stop(): void {
    this.#stopped = true;
    clearTimeout(this.#reconnectTimer);
    clearTimeout(this.#uploadTimer);
    this.#drop();
    if (this.#status !== "signed-out" && this.#status !== "another-member") {
      this.#status = "offline";
    }
    this.#changed();
  }

  /** What the device knows now. The same object until something changes. */
  readonly getState = (): SyncState => this.#state;

  /** Calls a listener whenever the state changes, until the returned function is called. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /** Creates a personal or shared space, and returns its id. Spaces at the start and end of the
   *  name are dropped. A name another space the member sees has is numbered, as in "Home 2". It
   *  takes the first colour no space the member sees uses, archived ones left out. */
  createSpace(kind: SpaceKind.PERSONAL | SpaceKind.SHARED, name: string): string {
    const spaceId = newId();
    const trimmed = name.trim();
    const { spaces, budget } = this.#state;
    const colour = defaultSpaceColour(
      [...spaces, ...(budget ? [budget.space] : [])].map((s) => s.colour),
    );
    this.#make(`creating “${trimmed}”`, {
      case: "spaceCreate",
      value: { spaceId, kind, name: trimmed, colour },
    });
    return spaceId;
  }

  /** Changes a personal or shared space's colour to one in the palette. */
  setSpaceColour(spaceId: string, colour: SpaceColour): void {
    this.#make(`changing a space's colour to ${colour}`, {
      case: "spaceSetColour",
      value: { spaceId, colour },
    });
  }

  /** Shows or hides a space's done tasks in its list, for everyone who sees it. */
  setSpaceShowDone(spaceId: string, showDone: boolean): void {
    this.#make(showDone ? "showing a space's done tasks" : "hiding a space's done tasks", {
      case: "spaceSetShowDone",
      value: { spaceId, showDone },
    });
  }

  /** Renames a personal or shared space. Spaces at the start and end of the name are dropped. */
  renameSpace(spaceId: string, name: string): void {
    const trimmed = name.trim();
    this.#make(`renaming a space to “${trimmed}”`, {
      case: "spaceRename",
      value: { spaceId, name: trimmed },
    });
  }

  /** Archives a personal or shared space, which leaves every list and space picker, with its items
   *  kept, read-only, until it's restored. */
  archiveSpace(spaceId: string): void {
    this.#make("archiving a space", {
      case: "spaceSetArchived",
      value: { spaceId, archived: true },
    });
  }

  /** Restores an archived space, as it was before it was archived. */
  restoreSpace(spaceId: string): void {
    this.#make("restoring a space", {
      case: "spaceSetArchived",
      value: { spaceId, archived: false },
    });
  }

  /** Why the household would refuse this name for a new space, or for the space `renaming` if
   *  given, as far as the device knows, or null if it wouldn't: a name that's blank or too long
   *  once trimmed, or a rename to the name of another space the member sees, ignoring case. */
  nameProblem(name: string, renaming?: string): string | null {
    const trimmed = name.trim();
    const problem = spaceNameProblem(trimmed);
    if (problem || renaming === undefined) return problem;
    const others = [...this.#state.spaces, ...this.#state.archivedSpaces].filter(
      ({ id, kind }) => id !== renaming && kind !== SpaceKind.INBOX,
    );
    return nameClashProblem(trimmed, others);
  }

  /** Adds a task, its title trimmed, at the end of a space's list, with any `words` starting its
   *  document; given a date, a time in minutes after midnight puts it on that day's page, and a
   *  `repeat` rule repeats it. Returns the task's id. */
  addTask(spaceId: string, title: string, more?: AddedTask): string {
    const [itemId = ""] = this.addTasks(spaceId, [title], more);
    return itemId;
  }

  /** Adds tasks in one action, in the order of their `titles`, each trimmed, at the end of a
   *  space's list, each with the same `more`, as `addTask` adds one. Returns their ids. */
  addTasks(spaceId: string, titles: readonly string[], more?: AddedTask): string[] {
    const date = more?.date ?? "";
    const time = more?.time ?? null;
    const rule = date !== "" ? (more?.repeat?.rule ?? null) : null;
    const calendar = date !== "" ? this.#calendarPlanner() : null;
    const itemIds: string[] = [];
    const changes = titles.flatMap((title): ChangeInit[] => {
      const itemId = newId();
      itemIds.push(itemId);
      const create: ChangeInit = {
        case: "itemCreate",
        value: { itemId, kind: ItemKind.TASK, spaceId, title: title.trim(), date },
      };
      const lines = wordLines(spaceId, itemId, more?.words ?? "");
      const timed: ChangeInit[] =
        date !== "" && time !== null
          ? [{ case: "itemSetTime", value: { itemId, time: timeOfDay(time) } }]
          : [];
      const repeating: ChangeInit[] = rule
        ? [
            {
              case: "itemSetRepeat",
              value: {
                itemId,
                repeat: formatRepeat(rule),
                repeatFrom: repeatFromKind(more?.repeat?.from ?? "schedule"),
              },
            },
          ]
        : [];
      const stickers = calendar
        ? calendar.plan(itemId, StickerKind.TASK, { kind: "task", date, time }, new Set())
        : [];
      return [create, ...lines, ...timed, ...repeating, ...stickers];
    });
    if (changes.length === 0) return itemIds;
    const [first = ""] = titles;
    const describe =
      titles.length > 1
        ? `adding “${first.trim()}” and ${titles.length - 1} more`
        : `adding “${first.trim()}”`;
    this.#make(describe, ...changes);
    return itemIds;
  }

  /** Why the household would refuse this title for an item of `kind`, a task unless it says
   *  otherwise, or null if it wouldn't: one that's too long once trimmed, or blank but on a note,
   *  which can be untitled. */
  titleProblem(title: string, kind = ItemKind.TASK): string | null {
    const trimmed = title.trim();
    return kind === ItemKind.NOTE ? noteTitleProblem(trimmed) : itemTitleProblem(trimmed);
  }

  /** Changes a task's or a note's title, or with an empty title makes a note untitled. Spaces at
   *  its start and end are dropped. A fresh page's note that isn't made yet is made with the title,
   *  as something put on its page makes it, unless the title is empty. */
  setTitle(itemId: string, title: string): void {
    const value = { itemId, title: title.trim() };
    const fresh = this.#state.items.has(itemId) ? undefined : this.#freshNotes.get(itemId);
    if (fresh) {
      if (value.title === "") return;
      this.#make(`adding “${value.title}”`, {
        case: "itemCreate",
        value: { ...value, kind: ItemKind.NOTE, spaceId: fresh.spaceId },
      });
      return;
    }
    const kind = this.#state.items.get(itemId)?.kind === ItemKind.NOTE ? "note" : "task";
    const describe =
      value.title === "" ? `clearing a ${kind}'s title` : `renaming a ${kind} to “${value.title}”`;
    this.#make(describe, { case: "itemSetTitle", value });
  }

  /** Makes a note titled `title` in a space, at the end of its notebook, and returns its id: an
   *  untitled note when the title is empty. Its first page is made once something is first put on
   *  it. Spaces at the title's ends are dropped. */
  addNote(spaceId: string, title: string): string {
    const itemId = newId();
    const trimmed = title.trim();
    this.#make(trimmed === "" ? "adding a note" : `adding “${trimmed}”`, {
      case: "itemCreate",
      value: { itemId, kind: ItemKind.NOTE, spaceId, title: trimmed },
    });
    return itemId;
  }

  /** Keeps a fresh page of a space's notebook, as the first page of the untitled note `noteId`:
   *  the note is made with that page only once something is first put on it, in the same action,
   *  so a fresh page left empty makes nothing. */
  startFreshNote(note: { noteId: string; spaceId: string }): void {
    this.#freshNotes.set(note.noteId, { spaceId: note.spaceId });
  }

  /** The space of a fresh page's note that `startFreshNote` started, whether or not it has been
   *  made since. */
  freshNoteOf(noteId: string): { spaceId: string } | undefined {
    return this.#freshNotes.get(noteId);
  }

  /** Adds a page to a note, after its last page, with the last page's guides, and returns the
   *  page's id. */
  addNotePage(noteId: string): string {
    const pageId = newId();
    const last = pagesOfNote(noteId, this.#state.pages.values()).at(-1)?.pageId;
    const guides = this.guidesOf(last ?? itemPageId(noteId));
    const value = { pageId, kind: PageKind.ITEM, itemId: noteId, ...pageSizeFor("item"), guides };
    const note = this.#state.items.get(noteId);
    const title = note ? titleOf(note) : "a note";
    this.#make(`adding a page to “${title}”`, { case: "pageCreate", value });
    return pageId;
  }

  /** The guides an item's page is drawn with, or, before it's made, would be made with: a note's
   *  page starts with those of the page before it in its notebook, and any other page, or the first
   *  of an empty notebook, blank. A calendar page's are always blank. */
  guidesOf(pageId: string): PageGuides {
    const made = this.#state.pages.get(pageId);
    if (made) return guidesNamed(made.guides);
    const chosen = this.#freshGuides.get(pageId);
    if (chosen) return chosen;
    const [kind = "", itemId = ""] = pageId.split(":");
    if (kind !== "item" || pageId !== itemPageId(itemId)) return "blank";
    const note = this.#state.items.get(itemId);
    const spaceId = note
      ? note.kind === ItemKind.NOTE
        ? note.spaceId
        : undefined
      : this.#freshNotes.get(itemId)?.spaceId;
    if (spaceId === undefined) return "blank";
    const pages = notebookPages(this.#state, spaceId);
    const at = pages.findIndex((page) => page.pageId === pageId);
    return guidesBefore(pages, at === -1 ? pages.length : at, this.#state.pages);
  }

  /** Changes the guides printed on an item's page, making the page with them if nothing has been
   *  put on it yet. A fresh page keeps them until something is put on it, and its note is made. */
  setPageGuides(pageId: string, guides: PageGuides): void {
    const describe = `changing a page's guides to ${guides}`;
    if (this.#state.pages.has(pageId)) {
      this.#make(describe, { case: "pageSetGuides", value: { pageId, guides } });
      return;
    }
    const [, itemId = ""] = pageId.split(":");
    if (!this.#state.items.has(itemId) && this.#freshNotes.has(itemId)) {
      this.#freshGuides.set(pageId, guides);
      this.#changed();
      return;
    }
    const creating = this.#creatingPage(pageId, guides);
    if (creating.length > 0) this.#make(describe, ...creating);
  }

  /** Deletes a page added to a note, with its ink, text and stickers. */
  deleteNotePage(pageId: string): void {
    const noteId = this.#state.pages.get(pageId)?.itemId ?? "";
    const note = this.#state.items.get(noteId);
    const title = note ? titleOf(note) : "a note";
    this.#make(`deleting a page of “${title}”`, { case: "pageDelete", value: { pageId } });
  }

  /** Sticks a task, event or note on a free page as a reference, with its top-left corner at `at`,
   *  kept on the page, or else in the next free spot below what the device holds of it, making the
   *  page if nothing is on it yet. */
  stickOnPage(pageId: string, itemId: string, at?: Point): void {
    const item = this.#state.items.get(itemId);
    if (!item) return;
    const kind = stickerKindOf(item);
    const value = {
      stickerId: newId(),
      pageId,
      ...this.#stickerSpot(pageId, kind, at),
      itemId,
      kind,
    };
    this.#make(`sticking “${titleOf(item)}” on a page`, ...this.#creatingPage(pageId), {
      case: "stickerPlace",
      value,
    });
  }

  /** Makes an item at the end of its space's list and sticks it on a free page at `at`, as
   *  `stickOnPage` does, in one action, with an event's stickers on its days too. Returns its id. */
  stickNew(pageId: string, at: Point, made: MadeOnPage): string {
    const itemId = newId();
    const title = made.title.trim();
    const { spaceId } = made;
    const kinds = {
      task: [ItemKind.TASK, StickerKind.TASK],
      note: [ItemKind.NOTE, StickerKind.NOTE],
      event: [ItemKind.EVENT, StickerKind.EVENT],
    } as const;
    const [itemKind, kind] = kinds[made.kind];
    const value = { itemId, kind: itemKind, spaceId, title };
    const creating: ChangeInit[] =
      made.kind === "event"
        ? [
            { case: "itemCreate", value: { ...value, ...timeChange(made.time) } },
            ...this.#onCalendar(itemId, StickerKind.EVENT, { kind: "event", time: made.time }),
          ]
        : [{ case: "itemCreate", value }];
    const sticker = {
      stickerId: newId(),
      pageId,
      ...this.#stickerSpot(pageId, kind, at),
      itemId,
      kind,
    };
    this.#make(
      title === "" ? "adding a note on a page" : `adding “${title}” on a page`,
      ...this.#creatingPage(pageId),
      ...creating,
      { case: "stickerPlace", value: sticker },
    );
    return itemId;
  }

  #stickerSpot(pageId: string, kind: StickerKind, at?: Point): Point {
    const page = this.#state.pages.get(pageId) ?? pageSizeFor("item");
    if (at) return keepOnPage(at, stickerSize(kind, pageId), page);
    const { pages, stickers } = this.#state;
    const size = pageSizeFor("item");
    return spotOnPage(pageId, kind, pages, stickers.values(), size, this.#limitsOn(pageId)).at;
  }

  /** Takes a sticker off its page. Its item stays as it is. */
  takeOffPage(stickerId: string): void {
    const sticker = this.#state.stickers.get(stickerId);
    const item = sticker && this.#state.items.get(sticker.itemId);
    const title = item ? `“${titleOf(item)}”` : sticker?.imageId ? "a picture" : "an item";
    this.#make(`taking ${title} off a page`, { case: "stickerRemove", value: { stickerId } });
  }

  /** Sticks a picture with a caption on a note's page, its top-left corner at `at`, and returns its
   *  sticker's id. The device keeps its files until it has sent them, then the sticker: if the
   *  household refuses them, the sticker goes and `problems` says so. */
  stickPicture(pageId: string, at: Point, picked: PickedPicture, caption: string): string {
    const picture = { ...picked, imageId: newId(), pageId };
    this.#holdPicture(picture);
    this.#unsentPictures?.keep(picture);
    const creating = this.#creatingPage(pageId);
    if (creating.length > 0) this.#make(stickingPicture, ...creating);
    return this.stickPictureAgain(pageId, at, { imageId: picture.imageId, caption });
  }

  /** Sticks a picture that was on a page back on it, with its caption, as a new sticker whose
   *  top-left corner is at `at`, such as to undo taking it off. Returns the sticker's id. */
  stickPictureAgain(
    pageId: string,
    at: Point,
    { imageId, caption }: { imageId: string; caption: string },
  ): string {
    const stickerId = newId();
    const written = limitImageCaption(caption.trim()).trim();
    const waiting = this.#picturesHere.get(imageId)?.waiting ?? false;
    const shape = this.#imageSizes.get(imageId) ?? { width: 0, height: 0 };
    const size = imageStickerSize(shape, waiting || written !== "");
    const page = this.#state.pages.get(pageId) ?? pageSizeFor("item");
    const kind = StickerKind.IMAGE;
    const spot = keepOnPage(at, size, page);
    this.#make(stickingPicture, {
      case: "stickerPlace",
      value: { stickerId, pageId, ...spot, kind, imageId, caption: written },
    });
    return stickerId;
  }

  #holdPicture(picture: HeldPicture): void {
    if (!this.#picturesHere.has(picture.imageId)) {
      this.#picturesHere.set(picture.imageId, { ...picture, waiting: true });
    }
    this.#imageSizes.set(picture.imageId, { width: picture.width, height: picture.height });
  }

  #heldFor(waits: (imageId: string) => boolean): Set<Pending> {
    const stickers = new Set<string>();
    const actions = new Set<string>();
    for (const { change } of this.#pending) {
      const { change: made, actionId } = change;
      const holds =
        (made.case === "stickerPlace" && made.value.imageId !== "" && waits(made.value.imageId)) ||
        ((made.case === "stickerMove" || made.case === "stickerRemove") &&
          stickers.has(made.value.stickerId));
      if (!holds) continue;
      stickers.add(made.value.stickerId);
      if (actionId !== "") actions.add(actionId);
    }
    if (stickers.size === 0) return new Set();
    return new Set(
      this.#pending.filter(({ change: { change: made, actionId } }) => {
        if (actions.has(actionId)) return true;
        const sticker =
          made.case === "stickerPlace" ||
          made.case === "stickerMove" ||
          made.case === "stickerRemove"
            ? made.value.stickerId
            : "";
        return stickers.has(sticker);
      }),
    );
  }

  #waitsToUpload(imageId: string): boolean {
    return this.#picturesHere.get(imageId)?.waiting === true && !this.#uploaded.has(imageId);
  }

  #sendPictures(): void {
    if (!this.#upload || this.#uploading !== null || !this.#connected()) return;
    if (this.#restored !== "done" || this.#whyFrozen !== null) return;
    const creating = new Set(
      this.#pending.flatMap(({ change: { change } }) =>
        change.case === "pageCreate" ? [change.value.pageId] : [],
      ),
    );
    const next = [...this.#picturesHere.values()].find(
      ({ imageId, pageId }) => this.#waitsToUpload(imageId) && !creating.has(pageId),
    );
    if (!next) return;
    clearTimeout(this.#uploadTimer);
    this.#uploading = next.imageId;
    const { waiting: _, ...picture } = next;
    this.#upload(picture).then(
      (uploaded) => this.#uploadedPicture(next.imageId, uploaded),
      () => this.#uploadedPicture(next.imageId, "not-sent"),
    );
  }

  #uploadedPicture(imageId: string, uploaded: Uploaded): void {
    this.#uploading = null;
    if (uploaded === "sent") {
      this.#uploadAttempts = 0;
      this.#uploaded.add(imageId);
      this.#pushUnsent();
    } else if (uploaded === "not-sent") {
      if (this.#stopped) return;
      const delay = Math.min(1000 * 2 ** this.#uploadAttempts, longestReconnectDelay);
      this.#uploadAttempts += 1;
      this.#uploadTimer = setTimeout(() => this.#sendPictures(), delay);
      return;
    } else {
      this.#dropPicture(imageId, uploaded.refused);
      this.#sendPictures();
    }
    this.#changed();
  }

  #dropPicture(imageId: string, reason: string): void {
    const dropped = this.#heldFor((waiting) => waiting === imageId);
    this.#pending = this.#pending.filter((pending) => !dropped.has(pending));
    this.#unsent?.forget([...dropped].map(({ change }) => change.changeId));
    this.#picturesHere.delete(imageId);
    this.#unsentPictures?.forget([imageId]);
    this.#problems.push(`Couldn't save ${stickingPicture}: ${reason}`);
  }

  #settlePictures(): void {
    const placing = new Set(
      this.#pending.flatMap(({ change: { change } }) =>
        change.case === "stickerPlace" && change.value.imageId !== "" ? [change.value.imageId] : [],
      ),
    );
    const settled: string[] = [];
    for (const [imageId, picture] of this.#picturesHere) {
      if (!picture.waiting || placing.has(imageId)) continue;
      settled.push(imageId);
      if (this.#uploaded.has(imageId))
        this.#picturesHere.set(imageId, { ...picture, waiting: false });
      else this.#picturesHere.delete(imageId);
    }
    if (settled.length > 0) this.#unsentPictures?.forget(settled);
  }

  #keepPictures(): void {
    if (!this.#keptPictures || this.#restored !== "done") return;
    const wanted = new Map<string, string>();
    for (const { sticker } of this.#stickers.values()) {
      if (sticker.imageId !== "" && this.#keptPages.has(sticker.pageId)) {
        wanted.set(sticker.imageId, sticker.pageId);
      }
    }
    const connected = this.#connected();
    const each = [...wanted].map(([imageId, pageId]) => `${imageId} ${pageId}`).sort();
    const of = `${connected} ${each.join()}`;
    if (of === this.#keptPicturesOf) return;
    this.#keptPicturesOf = of;
    this.#keptPictures.keepOnly(wanted, connected);
  }

  /** Moves a note, with everything under it, to the end of another space's list, taking it out of
   *  its parent first, which takes its sticker off the parent's first page. A fresh page's note
   *  that isn't made yet is made in that space instead, once something is put on it. */
  moveNote(itemId: string, spaceId: string): void {
    const fresh = this.#state.items.has(itemId) ? undefined : this.#freshNotes.get(itemId);
    if (!fresh) {
      this.#moveToSpace(itemId, spaceId);
      return;
    }
    if (fresh.spaceId === spaceId) return;
    this.#freshNotes.set(itemId, { spaceId });
    this.#changed();
  }

  /** Changes an event's description, which its Google event holds too. */
  setDescription(itemId: string, description: string): void {
    const value = { itemId, description };
    this.#make("changing an event's description", { case: "itemSetDescription", value });
  }

  /** Changes a task's date, a plain ISO 8601 date, or clears it when empty, which clears its time,
   *  moving its sticker to that day's page, or taking it off. A `time` in minutes after midnight
   *  gives the task that time too. */
  setDate(itemId: string, date: string, time?: number | null): void {
    const given = date !== "" && typeof time === "number" ? time : undefined;
    const item = this.#state.items.get(itemId);
    const kept = item?.time ? minutesOf(item.time) : null;
    const calendar = this.#onCalendar(itemId, StickerKind.TASK, {
      kind: "task",
      date: date || null,
      time: given ?? kept,
    });
    const timed: ChangeInit[] =
      given === undefined
        ? []
        : [{ case: "itemSetTime", value: { itemId, time: timeOfDay(given) } }];
    this.#make(
      "changing a task's date",
      { case: "itemSetDate", value: { itemId, date } },
      ...timed,
      ...calendar,
    );
  }

  /** Changes a dated task's time of day, as "19:00", or clears it when empty, moving its sticker on
   *  its day's page to that time, or taking it off, since only tasks with a time go there. */
  setTime(itemId: string, time: string): void {
    const item = this.#state.items.get(itemId);
    const minutes = time === "" ? null : minutesOf(time);
    const calendar = item?.date
      ? this.#onCalendar(itemId, StickerKind.TASK, { kind: "task", date: item.date, time: minutes })
      : [];
    this.#make(
      time === "" ? "taking a task's time off" : `setting a task's time to ${time}`,
      { case: "itemSetTime", value: { itemId, time } },
      ...calendar,
    );
  }

  /** Sets the rule a task repeats by, and where its next date comes from, or stops it repeating
   *  when `rule` is null. A task without a date gets the rule's first date from today. */
  setRepeat(itemId: string, rule: RepeatRule | null, from: RepeatFrom): void {
    const item = this.#state.items.get(itemId);
    const title = item?.title ?? "a task";
    if (!rule) {
      const value = { itemId, repeat: "", repeatFrom: RepeatFromKind.UNSPECIFIED };
      this.#make(`stopping “${title}” repeating`, { case: "itemSetRepeat", value });
      return;
    }
    const value = { itemId, repeat: formatRepeat(rule), repeatFrom: repeatFromKind(from) };
    const changes: ChangeInit[] = [{ case: "itemSetRepeat", value }];
    if (item?.date === "") {
      const today = this.#today();
      const date = firstDateOf({ rule, from }, "", today) ?? today;
      changes.unshift({ case: "itemSetDate", value: { itemId, date } });
      changes.push(...this.#onCalendar(itemId, StickerKind.TASK, this.#taskOn(item, date)));
    }
    this.#make(`making “${title}” repeat`, ...changes);
  }

  /** Changes a budget item's amount, in the currency's minor units. */
  setAmount(itemId: string, amount: bigint): void {
    const title = this.#state.items.get(itemId)?.title ?? "an item";
    this.#make(`changing “${title}”`, { case: "itemSetAmount", value: { itemId, amount } });
  }

  /** Changes whether a budget item is paid by hand, which shows it on Today and the calendar on its
   *  due dates to be ticked, or paid automatically. One paid automatically until then comes due on
   *  its next due date from `today`, set with it as one action. */
  setPaidByHand(itemId: string, paidByHand: boolean, today: string): void {
    const item = this.#state.items.get(itemId);
    const title = item?.title ?? "an item";
    const date = paidByHand && item ? dueOncePaidByHand(item, today) : null;
    this.#make(
      `changing how “${title}” is paid`,
      ...(date ? [{ case: "itemSetDate", value: { itemId, date } } as const] : []),
      { case: "itemSetPaidByHand", value: { itemId, paidByHand } },
    );
  }

  /** Changes how often a budget item comes, by `rule` from its own dates, and when it's next due
   *  with it, given a `date`, as one action. */
  setBudgetRepeat(itemId: string, rule: RepeatRule, date?: string): void {
    const title = this.#state.items.get(itemId)?.title ?? "an item";
    const repeat = formatRepeat(rule);
    const value = { itemId, repeat, repeatFrom: RepeatFromKind.SCHEDULE };
    this.#make(
      `changing how often “${title}” comes`,
      ...(date ? [{ case: "itemSetDate", value: { itemId, date } } as const] : []),
      { case: "itemSetRepeat", value },
    );
  }

  /** Changes when a budget item is next due, and how often it comes with it, given a `rule`, as
   *  one action. */
  setBudgetDate(itemId: string, date: string, rule?: RepeatRule): void {
    const title = this.#state.items.get(itemId)?.title ?? "an item";
    const repeat = rule ? formatRepeat(rule) : null;
    this.#make(
      `changing when “${title}” is due`,
      { case: "itemSetDate", value: { itemId, date } },
      ...(repeat
        ? [
            {
              case: "itemSetRepeat",
              value: { itemId, repeat, repeatFrom: RepeatFromKind.SCHEDULE },
            } as const,
          ]
        : []),
    );
  }

  /** Changes what kind of budget item an item is. Income and a Budget are paid automatically, and
   *  a Budget comes monthly with no due date; a Budget turning into another kind is next due on
   *  `date`, which only it takes. */
  setBudgetKind(itemId: string, budgetKind: BudgetKind, date = ""): void {
    const title = this.#state.items.get(itemId)?.title ?? "an item";
    const value = { itemId, budgetKind, date };
    this.#make(`changing what “${title}” is`, { case: "itemSetBudgetKind", value });
  }

  /** Sets a Debt's balance on the day `on`, in minor units, and its yearly rate from then in
   *  hundredths of a percent, or the rate before when `rate` is left out, by adding a statement. */
  setDebtStatement(
    itemId: string,
    { on, balance, rate }: { on: string; balance: bigint; rate?: number },
  ): void {
    const title = this.#state.items.get(itemId)?.title ?? "a debt";
    const value = { statementId: newId(), itemId, on, balance, rate };
    this.#make(`setting “${title}”'s balance`, { case: "debtSetStatement", value });
  }

  /** Deletes the statement `statementId`, so a Debt's balance and rate come from the one before. */
  deleteDebtStatement(statementId: string): void {
    const statements = this.#state.budget?.debtStatements ?? this.#state.debtStatements;
    const itemId = statements.get(statementId)?.itemId ?? "";
    const title = this.#state.items.get(itemId)?.title ?? "a debt";
    const value = { statementId };
    this.#make(`deleting a statement of “${title}”`, { case: "debtDeleteStatement", value });
  }

  /** Adds a budget item, its title trimmed, to the Budget space `spaceId` as one action: at the
   *  end of its kind, or at `position` among its kind's lines, with any `words` starting its
   *  document, and for a Debt the balance of a `statement`. Returns the item's id. */
  addBudgetItem(spaceId: string, title: string, added: AddedBudgetItem): string {
    const itemId = newId();
    const { budgetKind, amount, repeat, date, paidByHand, words = "", position, statement } = added;
    const kind = budgetKindName(budgetKind);
    const value = {
      itemId,
      kind: ItemKind.BUDGET,
      spaceId,
      title: title.trim(),
      budgetKind,
      amount,
      repeat: kind === "budget" ? budgetRule : formatRepeat(repeat),
      date: kind !== null && hasDueDate(kind) ? date : "",
      paidByHand: kind !== null && canBePaidByHand(kind) && paidByHand,
    };
    const placed: ChangeInit[] = position
      ? [{ case: "itemSetPosition", value: { itemId, position } }]
      : [];
    const balance: ChangeInit[] =
      statement && kind === "debt"
        ? [{ case: "debtSetStatement", value: { statementId: newId(), itemId, ...statement } }]
        : [];
    this.#make(
      `adding “${value.title}”`,
      { case: "itemCreate", value },
      ...placed,
      ...wordLines(spaceId, itemId, words),
      ...balance,
    );
    return itemId;
  }

  /** Why a draft of the Budget space can't be called `name`, or null if it can. */
  draftNameProblem(name: string): string | null {
    return budgetDraftNameProblem(name.trim());
  }

  /** Opens a new draft of the Budget space called `name`, with no changes yet, and returns its id. */
  createDraft(name: string): string {
    const draftId = newId();
    const value = { draftId, name: name.trim() };
    this.#make(`starting the draft “${value.name}”`, { case: "draftCreate", value });
    return draftId;
  }

  /** Renames an open draft of the Budget space. */
  renameDraft(draftId: string, name: string): void {
    const value = { draftId, name: name.trim() };
    this.#make(`renaming the draft “${this.#draftName(draftId)}”`, { case: "draftRename", value });
  }

  /** Throws an open draft away, with its changes, changing nothing in the plan. */
  discardDraft(draftId: string): void {
    const value = { draftId };
    this.#make(`throwing away “${this.#draftName(draftId)}”`, { case: "draftDiscard", value });
  }

  /** Makes an open draft the plan, closing it and keeping the plan before as an earlier plan. */
  applyDraft(draftId: string): void {
    const value = { draftId, on: this.#today() };
    this.#make(`making “${this.#draftName(draftId)}” the plan`, { case: "draftApply", value });
  }

  /** Makes `changes` to items and lines in an open draft, as one action described by `describe`. */
  changeDraft(draftId: string, changes: readonly DraftChangeInit[], describe: string): void {
    if (changes.length === 0) return;
    this.#make(
      describe,
      ...changes.map((change) => ({
        case: "draftChange" as const,
        value: { ...change, draftId },
      })),
    );
  }

  /** Takes back what an open draft does to the item or line `targetId`. */
  undoDraftChange(draftId: string, targetId: string): void {
    const value = { draftId, targetId };
    this.#make(`taking back a change in “${this.#draftName(draftId)}”`, {
      case: "draftUndoChange",
      value,
    });
  }

  /** Takes back the statement an open draft sets for the Debt `itemId`, keeping its other changes
   *  to it. */
  undoDraftStatement(draftId: string, itemId: string): void {
    const value = { draftId, itemId };
    this.#make(`taking back a balance in “${this.#draftName(draftId)}”`, {
      case: "draftUndoStatement",
      value,
    });
  }

  /** Opens a new draft called `name` that puts the earlier plan `versionId` back, as of today, and
   *  returns its id. */
  draftFromVersion(versionId: string, name: string): string {
    const draftId = newId();
    const value = { draftId, versionId, name: name.trim(), on: this.#today() };
    this.#make(`opening “${value.name}”`, { case: "draftFromVersion", value });
    return draftId;
  }

  #draftName(draftId: string): string {
    return this.#state.budget?.drafts.get(draftId)?.name ?? "a draft";
  }

  /** Moves a task, with everything under it, to the end of another space's list, taking it out of
   *  its parent first, which takes its sticker off the parent's first page. */
  moveTask(itemId: string, spaceId: string): void {
    this.#moveToSpace(itemId, spaceId);
  }

  /** Moves an item of any kind, with everything under it, to the end of another space's list,
   *  taking it out of its parent first, which takes its sticker off the parent's first page.
   *  Returns where it was, to put it back with `putBack`, or null when nothing moved. */
  moveToSpace(itemId: string, spaceId: string): ItemPlace | null {
    const item = this.#state.items.get(itemId);
    if (!item || item.spaceId === spaceId) return null;
    this.#moveToSpace(itemId, spaceId);
    return { spaceId: item.spaceId, parentId: item.parentId, position: item.position };
  }

  /** Puts an item moved to another space back where it was: under the item it was under, when
   *  that's still there, or else in its space's list, at the place it had among those beside it. */
  putBack(itemId: string, { spaceId, parentId, position }: ItemPlace): void {
    const item = this.#state.items.get(itemId);
    if (!item) return;
    const parent = parentId === "" ? undefined : this.#state.items.get(parentId);
    const placing: ChangeInit[] = parent
      ? this.#puttingUnder(item, parent.id)
      : item.spaceId === spaceId
        ? []
        : [{ case: "itemMove", value: { itemId, spaceId } }];
    if (placing.length === 0) return;
    this.#make(`putting “${titleOf(item)}” back`, ...placing, {
      case: "itemSetPosition",
      value: { itemId, position },
    });
  }

  /** Moves an item within its list, to just after `after`, one of the items beside it, or to the
   *  start when null, giving new positions to as few of them as it can. */
  moveInList(itemId: string, after: string | null): void {
    const item = this.#state.items.get(itemId);
    if (!item) return;
    const siblings = [...this.#state.items.values()]
      .filter(({ spaceId, parentId }) => spaceId === item.spaceId && parentId === item.parentId)
      .sort(byPosition);
    const others = siblings.filter(({ id }) => id !== itemId);
    const index = after === null ? 0 : others.findIndex(({ id }) => id === after) + 1;
    if (index < 0 || (after !== null && index === 0)) return;
    const ordered = [...others.slice(0, index), item, ...others.slice(index)];
    if (ordered.every((each, at) => each === siblings[at])) return;
    const changes = [...positionsInOrder(ordered, itemId)].map(
      ([id, position]): ChangeInit => ({
        case: "itemSetPosition",
        value: { itemId: id, position },
      }),
    );
    this.#make(`moving “${titleOf(item)}” in its list`, ...changes);
  }

  /** Puts an item at the end of the items under another, with its sticker going to a note's first
   *  page unless one is there already, or back at the end of its space's list when `parentId` is
   *  null. Under an item in another space, it moves there with what's under it. */
  putUnder(itemId: string, parentId: string | null): void {
    const item = this.#state.items.get(itemId);
    if (!item || item.parentId === (parentId ?? "")) return;
    const parent = parentId === null ? undefined : this.#state.items.get(parentId);
    if (parentId !== null && !parent) return;
    const describe = parent
      ? `putting “${titleOf(item)}” under “${titleOf(parent)}”`
      : `taking out “${titleOf(item)}”`;
    this.#make(describe, ...this.#puttingUnder(item, parentId));
  }

  /** Turns a task into a note, which clears its date, time and repeat rule, and takes its stickers
   *  off the calendar's pages, where notes don't go. Its lines become text on the note's first page,
   *  below what's on it, and the items under it stay, with a sticker there below that. */
  turnIntoNote(itemId: string): void {
    const item = this.#state.items.get(itemId);
    if (!item || item.kind !== ItemKind.TASK) return;
    const value = { itemId, kind: ItemKind.NOTE };
    const removals = [...this.#state.stickers.values()]
      .filter((sticker) => sticker.itemId === itemId && sticker.occurrence !== "")
      .map(({ id }): ChangeInit => ({ case: "stickerRemove", value: { stickerId: id } }));
    const lines = [...this.#state.listLines.values()]
      .filter(({ parentId }) => parentId === itemId)
      .sort(byPosition);
    const deletions = lines.map(
      ({ id }): ChangeInit => ({ case: "listLineDelete", value: { lineId: id } }),
    );
    const pageId = itemPageId(itemId);
    const layout: Layout = { ...this.#layout(), writing: [], notes: new Set([itemId]) };
    const unplaced = this.#childrenOf(item).filter(
      (child) => !this.#isStuckOn(pageId, child.id, layout),
    );
    const creating =
      lines.length > 0 || unplaced.length > 0 ? this.#creatingNotePage(item, layout) : [];
    const writing = this.#writingOnNotePage(item, lines, layout);
    const placing = unplaced.flatMap((child) =>
      this.#stickOnBody(itemId, child.id, stickerKindOf(child), layout),
    );
    this.#make(
      `turning “${item.title}” into a note`,
      ...deletions,
      { case: "itemSetKind", value },
      ...removals,
      ...creating,
      ...writing,
      ...placing,
    );
  }

  /** Turns a task into an event at `time` in `spaceId`, which has a Google calendar, moving it
   *  there with what's under it, and its calendar stickers to the day it starts on this device. */
  turnIntoEvent(itemId: string, event: { time: EventTime; spaceId: string }): void {
    const item = this.#state.items.get(itemId);
    if (!item || item.kind !== ItemKind.TASK) return;
    const { time, spaceId } = event;
    const moving = spaceId !== item.spaceId;
    const takeOut: ChangeInit[] =
      moving && item.parentId ? [{ case: "itemSetParent", value: { itemId, parentId: "" } }] : [];
    const move: ChangeInit[] = moving ? [{ case: "itemMove", value: { itemId, spaceId } }] : [];
    const value = { itemId, kind: ItemKind.EVENT, ...timeChange(time) };
    const removals = (moving ? this.#placedStickers(item) : []).map(
      ({ id }): ChangeInit => ({ case: "stickerRemove", value: { stickerId: id } }),
    );
    const calendar = this.#calendarPlanner().plan(
      itemId,
      StickerKind.EVENT,
      { kind: "event", time },
      new Set(),
    );
    this.#make(
      `turning “${item.title}” into an event`,
      ...takeOut,
      ...move,
      { case: "itemSetKind", value },
      ...removals,
      ...calendar,
    );
  }

  /** Adds a task at the end of what's under a task or an event, in its space, or under a note with
   *  its sticker in the next free spot of the note's first page. Spaces at the start and end of the
   *  title are dropped. */
  addTaskUnder(parentId: string, title: string): string | null {
    const parent = this.#state.items.get(parentId);
    if (!parent) return null;
    const itemId = newId();
    const trimmed = title.trim();
    const create: ChangeInit = {
      case: "itemCreate",
      value: { itemId, kind: ItemKind.TASK, spaceId: parent.spaceId, title: trimmed },
    };
    const set: ChangeInit = { case: "itemSetParent", value: { itemId, parentId } };
    const placing =
      parent.kind === ItemKind.NOTE ? this.#stickOnBody(parentId, itemId, StickerKind.TASK) : [];
    this.#make(`adding “${trimmed}”`, create, set, ...placing);
    return itemId;
  }

  /** Makes the document of the task or event `itemId` hold these lines, as one action: an event's
   *  description, lines of text, and the tasks under it, added, changed, turned, moved and deleted
   *  as `documentChanges` says. Returns the task lines it can't hold yet, as they have no title. */
  writeDocument(itemId: string, lines: readonly Line[]): WaitingTask[] {
    const parent = this.#state.items.get(itemId);
    if (!parent || parent.kind === ItemKind.NOTE) return [];
    const { items, listLines } = this.#state;
    const entries = documentEntries(itemId, listLines.values(), items.values());
    const { changes, waiting } = documentChanges(parent, entries, lines, {
      keeps: (taskId) => this.#hasAnythingToLose(taskId),
    });
    const made = changes.flatMap((change) => this.#documentChange(parent, change));
    if (made.length > 0) this.#make(`changing “${titleOf(parent)}”`, ...made);
    return waiting;
  }

  /** Changes the text of a line in a task's or an event's document, as Markdown. */
  editLine(lineId: string, markdown: string): void {
    const line = this.#state.listLines.get(lineId);
    if (!line || line.markdown === markdown) return;
    this.#make("changing a line", { case: "listLineEdit", value: { lineId, markdown } });
  }

  /** Deletes a task or a note, its stickers on every page, and its pages, in one action with what
   *  happens to the items under it: deleted with it, or moved up to its own parent or to the top of
   *  its space, in their order, each with its sticker in a spot of its own on its new page. */
  deleteTask(itemId: string, under: ItemsUnderDeleted = "delete"): void {
    const item = this.#state.items.get(itemId);
    const title = item ? titleOf(item) : "a task";
    const clearing = item ? this.#clearingUnder(item, under) : [];
    this.#make(`deleting “${title}”`, ...clearing, { case: "itemDelete", value: { itemId } });
  }

  /** Deletes tasks in one action, each with everything under it, as `deleteTask` deletes one. */
  deleteTasks(itemIds: readonly string[]): void {
    const known = itemIds.filter((itemId) => this.#state.items.has(itemId));
    const deepestFirst = known.flatMap((itemId) => [
      ...itemsUnder(itemId, this.#state.items.values()).reverse(),
      itemId,
    ]);
    const deletions = [...new Set(deepestFirst)].map(
      (itemId): ChangeInit => ({ case: "itemDelete", value: { itemId } }),
    );
    if (deletions.length === 0) return;
    const first = this.#state.items.get(known[0] ?? "");
    const title = first ? titleOf(first) : "a task";
    const describe =
      known.length > 1 ? `deleting “${title}” and ${known.length - 1} more` : `deleting “${title}”`;
    this.#make(describe, ...deletions);
  }

  /** Ticks a task, which adds a completion unless it's already done. A repeating task's tick is
   *  for its current occurrence, and moves it to its next date from today. A bill paid by hand
   *  ticks as a repeating task does. */
  tickTask(itemId: string): void {
    this.tickTasks([itemId]);
  }

  /** Ticks several tasks at once, as `tickTask` ticks each. A repeating task's stickers stay on the
   *  calendar's pages on the day ticked, and it gets new ones on its next date. */
  tickTasks(itemIds: readonly string[]): void {
    const today = this.#today();
    const calendar = this.#calendarPlanner();
    const ticks = itemIds.flatMap((itemId): ChangeInit[] => {
      const item = this.#state.items.get(itemId);
      const ticked = item ? tickOf(item, today) : { occurrence: "", nextDate: "" };
      const tick: ChangeInit = {
        case: "taskTick",
        value: { completionId: newId(), itemId, ...ticked },
      };
      if (ticked.nextDate === "") return [tick];
      const kept = new Set([...this.#tickedDays(itemId), ticked.occurrence]);
      const next = this.#taskOn(item, ticked.nextDate);
      return [tick, ...calendar.plan(itemId, StickerKind.TASK, next, kept)];
    });
    const first = this.#state.items.get(itemIds[0] ?? "")?.title ?? "a task";
    const describe =
      itemIds.length > 1 ? `ticking “${first}” and the tasks under it` : `ticking “${first}”`;
    if (ticks.length > 0) this.#make(describe, ...ticks);
  }

  /** Unticks a task's occurrence, whoever ticked it: by default its current one. If ticking a
   *  repeating task moved it, it goes back to the occurrence unless its date changed since, and so
   *  do its stickers on the calendar's pages. */
  untickTask(itemId: string, occurrence?: string): void {
    const item = this.#state.items.get(itemId);
    const value = { itemId, occurrence: occurrence ?? (item ? currentOccurrence(item) : "") };
    const back = item?.repeat && value.occurrence !== "" ? value.occurrence : null;
    const kept = new Set([...this.#tickedDays(itemId)].filter((day) => day !== back));
    const calendar =
      back === null
        ? []
        : this.#calendarPlanner().plan(itemId, StickerKind.TASK, this.#taskOn(item, back), kept);
    this.#make(
      `unticking “${item?.title ?? "a task"}”`,
      { case: "taskUntick", value },
      ...calendar,
    );
  }

  /** Moves a sticker within its page, which brings it to the top, keeping its day on a calendar
   *  page. */
  moveSticker(stickerId: string, x: number, y: number): void {
    this.#make("moving a sticker", { case: "stickerMove", value: { stickerId, x, y } });
  }

  /** Moves the item of a sticker on its day's page to a time on its timeline, or to none in its
   *  head: a task takes that time, or none and leaves the page; an event starts then, keeping its
   *  length, or an hour when it was all day, or happens all day. A done occurrence's stays. */
  moveOnDayPage(stickerId: string, time: number | null): void {
    const sticker = this.#state.stickers.get(stickerId);
    const item = sticker && this.#state.items.get(sticker.itemId);
    if (!sticker || !item || !movesItsItem(item, sticker.occurrence)) return;
    if (item.kind === ItemKind.EVENT) {
      const before = eventTimeOf(item);
      const after = before && retimeEvent(before, sticker.occurrence, sticker.occurrence, time);
      if (after) this.setEventTime(item.id, after);
      return;
    }
    const was = item.time === "" ? null : minutesOf(item.time);
    if (was !== time) this.setTime(item.id, time === null ? "" : timeOfDay(time));
  }

  /** Moves the item of a sticker on a day's page to another day, as one action, at a time on its
   *  timeline or none in its head, as `moveOnDayPage` moves it within its day. An all-day event
   *  keeps how many days it lasts. */
  moveToDay(stickerId: string, date: string, time: number | null): void {
    const sticker = this.#state.stickers.get(stickerId);
    const item = sticker && this.#state.items.get(sticker.itemId);
    if (!sticker || !item || date === sticker.occurrence) return;
    if (!movesItsItem(item, sticker.occurrence)) return;
    if (item.kind === ItemKind.EVENT) {
      const before = eventTimeOf(item);
      const after = before && retimeEvent(before, sticker.occurrence, date, time);
      if (after) this.setEventTime(item.id, after);
      return;
    }
    const itemId = item.id;
    const was = item.time === "" ? null : minutesOf(item.time);
    const timed: ChangeInit[] =
      was === time
        ? []
        : [{ case: "itemSetTime", value: { itemId, time: time === null ? "" : timeOfDay(time) } }];
    this.#make(
      `moving “${titleOf(item)}” to another day`,
      { case: "itemSetDate", value: { itemId, date } },
      ...timed,
      ...this.#onCalendar(itemId, StickerKind.TASK, { kind: "task", date, time }),
    );
  }

  /** Adds an event to a space that has a Google calendar, which the household writes it to and dates
   *  it from, and returns its id. Its stickers go on the pages of the days it happens on by this
   *  device's clock. Spaces at the title's ends are dropped. */
  addEvent(spaceId: string, event: { title: string; description: string; time: EventTime }) {
    const itemId = newId();
    const title = event.title.trim();
    const { description } = event;
    const value = { itemId, kind: ItemKind.EVENT, spaceId, title, description };
    this.#make(
      `adding “${title}”`,
      { case: "itemCreate", value: { ...value, ...timeChange(event.time) } },
      ...this.#onCalendar(itemId, StickerKind.EVENT, { kind: "event", time: event.time }),
    );
    return itemId;
  }

  /** Changes when an event happens, moving its stickers to the pages of the days it now happens on
   *  by this device's clock. */
  setEventTime(itemId: string, time: EventTime): void {
    const title = this.#state.items.get(itemId)?.title ?? "an event";
    this.#make(
      `changing when “${title}” happens`,
      { case: "eventSetTime", value: { itemId, ...timeChange(time) } },
      ...this.#onCalendar(itemId, StickerKind.EVENT, { kind: "event", time }),
    );
  }

  /** Moves an event to the end of the list of another space that has a Google calendar, and so to
   *  that calendar, taking it out of its parent first, and its sticker off a parent note's first
   *  page. Its stickers on the calendar's pages stay. */
  moveEvent(itemId: string, spaceId: string): void {
    this.#moveToSpace(itemId, spaceId);
  }

  /** Deletes an event, in Google Calendar too. */
  deleteEvent(itemId: string): void {
    const title = this.#state.items.get(itemId)?.title ?? "an event";
    this.#make(`deleting “${title}”`, { case: "itemDelete", value: { itemId } });
  }

  /** Makes these changes to a space's list as one action, in their order. A task added or put
   *  under a task or a note gets its sticker on that item's first page, as `addTaskUnder` places
   *  one. */
  editList(spaceId: string, edits: readonly ListEdit[]): void {
    if (edits.length === 0) return;
    const layout = this.#layout();
    const { budget } = this.#state;
    const { items, listLines } = budget?.space.id === spaceId ? budget : this.#state;
    const placed = new Map<string, string>();
    const parentOf = (itemId: string) => placed.get(itemId) ?? items.get(itemId)?.parentId ?? "";
    const changes = edits.flatMap((edit): ChangeInit[] => {
      switch (edit.kind) {
        case "addLine": {
          const { lineId, parentId, position, markdown, budgetKind } = edit;
          const value = { lineId, spaceId, parentId, position, markdown, budgetKind };
          return [{ case: "listLineCreate", value }];
        }
        case "editLine":
          return [
            { case: "listLineEdit", value: { lineId: edit.lineId, markdown: edit.markdown } },
          ];
        case "moveLine": {
          const { lineId, parentId, position } = edit;
          return [{ case: "listLineMove", value: { lineId, parentId, position } }];
        }
        case "deleteLine":
          return [{ case: "listLineDelete", value: { lineId: edit.lineId } }];
        case "lineToTask":
          return [{ case: "listLineToTask", value: { lineId: edit.lineId, title: edit.title } }];
        case "taskToLine": {
          const { itemId, markdown } = edit;
          return [{ case: "taskToListLine", value: { itemId, markdown } }];
        }
        case "addTask": {
          const { itemId, parentId, position } = edit;
          const title = edit.title.trim();
          placed.set(itemId, parentId);
          const value = { itemId, kind: ItemKind.TASK, spaceId, title };
          const onNote = items.get(parentId)?.kind === ItemKind.NOTE;
          const under: ChangeInit[] =
            parentId === ""
              ? []
              : [
                  { case: "itemSetParent", value: { itemId, parentId } },
                  ...(onNote ? this.#stickOnBody(parentId, itemId, StickerKind.TASK, layout) : []),
                ];
          return [
            { case: "itemCreate", value },
            ...under,
            { case: "itemSetPosition", value: { itemId, position } },
          ];
        }
        case "retitle":
          return [
            { case: "itemSetTitle", value: { itemId: edit.itemId, title: edit.title.trim() } },
          ];
        case "placeItem": {
          const { itemId, parentId, position } = edit;
          const item = items.get(itemId) ?? this.#turnedTask(itemId, spaceId);
          const was = parentOf(itemId);
          placed.set(itemId, parentId);
          const set: ChangeInit = { case: "itemSetPosition", value: { itemId, position } };
          if (!item || was === parentId) return [set];
          return [...this.#puttingUnder(item, parentId === "" ? null : parentId, layout), set];
        }
        case "deleteItem":
          return [{ case: "itemDelete", value: { itemId: edit.itemId } }];
      }
      return [];
    });
    const [first] = edits;
    const named = (id: string) => {
      const item = items.get(id);
      return item ? `“${titleOf(item)}”` : listLines.has(id) ? "a line" : "a task";
    };
    const describe =
      edits.length > 1
        ? "changing a list"
        : first?.kind === "addTask"
          ? `adding “${first.title.trim()}”`
          : first?.kind === "deleteItem"
            ? `deleting ${named(first.itemId)}`
            : first?.kind === "deleteLine"
              ? "deleting a line"
              : "changing a list";
    this.#make(describe, ...changes);
  }

  #turnedTask(lineId: string, spaceId: string): Item | undefined {
    const line = this.#state.listLines.get(lineId);
    if (!line) return undefined;
    const { parentId, position, createdBy, createdAt } = line;
    const task = { id: lineId, kind: ItemKind.TASK, spaceId, parentId, position };
    return create(ItemSchema, { ...task, createdBy, createdAt });
  }

  /** Puts a text group on a page, with its corner `at` and its first block, creating the page if
   *  nothing is on it yet. Returns the ids of the group and its block, new ones unless given. */
  addText(
    pageId: string,
    at: Point,
    width: number,
    markdown: string,
    { groupId, blockId }: { groupId: string; blockId: string } = {
      groupId: newId(),
      blockId: newId(),
    },
  ): { groupId: string; blockId: string } {
    this.#make(
      "adding text",
      ...this.#creatingPage(pageId),
      { case: "textGroupCreate", value: { groupId, pageId, ...at, width } },
      {
        case: "textBlockCreate",
        value: { blockId, groupId, order: orderBetween(null, null), markdown },
      },
    );
    return { groupId, blockId };
  }

  /** Puts a text group on a page, with its corner `at` and these lines as its blocks, as one
   *  action, creating the page if nothing is on it yet. */
  addLines(
    pageId: string,
    at: Point,
    width: number,
    groupId: string,
    lines: readonly Line[],
  ): void {
    let order: string | null = null;
    const blocks = lines.map((line): ChangeInit => {
      order = orderBetween(order, null);
      const value = { blockId: line.id, groupId, order, markdown: markdownOf(line) };
      return { case: "textBlockCreate", value };
    });
    this.#make(
      "adding text",
      ...this.#creatingPage(pageId),
      { case: "textGroupCreate", value: { groupId, pageId, ...at, width } },
      ...blocks,
    );
  }

  /** Makes a text group's blocks these lines, in this order, as one action: lines new to it are
   *  made, changed ones edited, ones out of their order moved, and ones gone deleted. */
  writeLines(groupId: string, lines: readonly Line[]): void {
    if (!this.#state.textGroups.has(groupId)) return;
    if (lines.length === 0) {
      this.deleteTextGroup(groupId);
      return;
    }
    const changes = blockChanges(blocksIn(groupId, this.#state.textBlocks), lines).map((change) =>
      blockChangeOf(groupId, change),
    );
    if (changes.length > 0) this.#make("changing text", ...changes);
  }

  /** Adds a block to a text group, after the block `after`, or at its start when null, and returns
   *  its id. */
  addBlock(groupId: string, after: string | null, markdown: string): string {
    const blockId = newId();
    const order = this.#orderAfter(groupId, after);
    this.#make("adding text", {
      case: "textBlockCreate",
      value: { blockId, groupId, order, markdown },
    });
    return blockId;
  }

  /** Changes a block's text, as Markdown. */
  editBlock(blockId: string, markdown: string): void {
    this.#make("changing text", { case: "textBlockEdit", value: { blockId, markdown } });
  }

  /** Deletes a block, with its group when it's the group's last. */
  deleteBlock(blockId: string): void {
    const block = this.#state.textBlocks.get(blockId);
    if (!block) return;
    const others = blocksIn(block.groupId, this.#state.textBlocks).filter(
      ({ id }) => id !== blockId,
    );
    if (others.length === 0) this.deleteTextGroup(block.groupId);
    else this.#make("deleting text", { case: "textBlockDelete", value: { blockId } });
  }

  /** Moves a text group within its page, which brings it to the top. */
  moveTextGroup(groupId: string, x: number, y: number): void {
    this.#make("moving text", { case: "textGroupMove", value: { groupId, x, y } });
  }

  /** Changes how wide a text group is, in points. */
  resizeTextGroup(groupId: string, width: number): void {
    this.#make("resizing text", { case: "textGroupResize", value: { groupId, width } });
  }

  /** Deletes a text group with its blocks. */
  deleteTextGroup(groupId: string): void {
    this.#make("deleting text", { case: "textGroupDelete", value: { groupId } });
  }

  /** Splits a text group before one of its blocks, other than its first: that block and those after
   *  it go to a new group with its corner `at`, as wide as the first. Returns the new group's id, or
   *  null if nothing was split. */
  splitTextGroup(blockId: string, at: Point): string | null {
    const block = this.#state.textBlocks.get(blockId);
    const group = block && this.#state.textGroups.get(block.groupId);
    if (!block || !group) return null;
    const blocks = blocksIn(group.id, this.#state.textBlocks);
    const from = blocks.findIndex(({ id }) => id === blockId);
    if (from <= 0) return null;
    const newGroupId = newId();
    const create: ChangeInit = {
      case: "textGroupCreate",
      value: { groupId: newGroupId, pageId: group.pageId, ...at, width: group.width },
    };
    const moves = blocks.slice(from).map(
      ({ id, order }): ChangeInit => ({
        case: "textBlockMove",
        value: { blockId: id, groupId: newGroupId, order },
      }),
    );
    this.#make("splitting text", create, ...moves);
    return newGroupId;
  }

  /** Takes lines out of a text group, in one action, to a group as wide on its page with its corner
   *  `at`, or moves the group there when they're all its lines, each changed to how it's given.
   *  Returns the id of the group they're in, or null if they aren't all the group's. */
  liftOutLines(groupId: string, lines: readonly Line[], at: Point): string | null {
    const group = this.#state.textGroups.get(groupId);
    const blocks = blocksIn(groupId, this.#state.textBlocks);
    const taken = new Set(lines.map(({ id }) => id));
    const ours = lines.every(({ id }) => this.#state.textBlocks.get(id)?.groupId === groupId);
    if (!group || lines.length === 0 || !ours) return null;
    const edits = lines.flatMap((line): ChangeInit[] => {
      const markdown = markdownOf(line);
      const was = this.#state.textBlocks.get(line.id)?.markdown;
      return was === markdown
        ? []
        : [{ case: "textBlockEdit", value: { blockId: line.id, markdown } }];
    });
    if (blocks.every(({ id }) => taken.has(id))) {
      this.#make("moving text", { case: "textGroupMove", value: { groupId, ...at } }, ...edits);
      return groupId;
    }
    const newGroupId = newId();
    let order: string | null = null;
    const moves = lines.map((line): ChangeInit => {
      order = orderBetween(order, null);
      return { case: "textBlockMove", value: { blockId: line.id, groupId: newGroupId, order } };
    });
    this.#make(
      "moving text",
      {
        case: "textGroupCreate",
        value: { groupId: newGroupId, pageId: group.pageId, ...at, width: group.width },
      },
      ...moves,
      ...edits,
    );
    return newGroupId;
  }

  /** Joins a text group onto the end of another on the same page: its blocks move there, after the
   *  other's, and it's deleted. */
  joinTextGroups(intoGroupId: string, fromGroupId: string): void {
    const into = this.#state.textGroups.get(intoGroupId);
    const from = this.#state.textGroups.get(fromGroupId);
    if (!into || !from || into.id === from.id || into.pageId !== from.pageId) return;
    let last = blocksIn(into.id, this.#state.textBlocks).at(-1)?.order ?? null;
    const moves = blocksIn(from.id, this.#state.textBlocks).map(({ id }): ChangeInit => {
      last = orderBetween(last, null);
      return { case: "textBlockMove", value: { blockId: id, groupId: into.id, order: last } };
    });
    this.#make("joining text", ...moves, {
      case: "textGroupDelete",
      value: { groupId: from.id },
    });
  }

  /** Whether the device can open a page now: any while connected or keeping no ink, but offline
   *  only one whose whole ink it holds, so nobody writes over ink they can't see: one in `inkHeld`,
   *  or one nobody else knows of yet, made here by a fresh note or a change not yet sent. */
  canOpenPage(pageId: string): boolean {
    const { status, inkHeld } = this.#state;
    const connected = status === "catching-up" || status === "up-to-date";
    return connected || inkHeld === null || inkHeld.has(pageId) || this.#madeHere(pageId);
  }

  #madeHere(pageId: string): boolean {
    if (this.#pages.has(pageId)) return false;
    const [kind = "", itemId = ""] = pageId.split(":");
    const firstOf = kind === "item" && pageId === itemPageId(itemId) ? itemId : null;
    if (firstOf !== null && this.#items.has(firstOf)) return false;
    if (firstOf !== null && this.#freshNotes.has(firstOf)) return true;
    return this.#pending.some(({ change: { change } }) =>
      change.case === "itemCreate"
        ? change.value.itemId === firstOf
        : change.case === "pageCreate" && isId(pageId) && change.value.pageId === pageId,
    );
  }

  /** Shows the ink of the page the device is on: pulls it first, unless it's caught up with it, and
   *  on connecting again, and keeps the strokes the household sends for it until it's on another.
   *  With a store, the page counts as opened now, among the pages it keeps. */
  followInk(pageId: string): void {
    if (pageId === this.#shownPage) return;
    this.#shownPage = pageId;
    this.#countOpened(pageId);
    if (!this.#inkCaughtUp.has(pageId) && pageId !== this.#inkPulling) {
      this.#inkQueue = this.#inkQueue.filter((queued) => queued !== pageId);
      this.#inkPulling = null;
      this.#pullInk(pageId);
    }
    if (this.#store) this.#changed();
  }

  /** Shows the ink of a page beside the one the device is on, such as a week's days or a day beside
   *  its month, as `followInk` does, until `hideInk` has been called for it as many times. With a
   *  store, the page counts as opened now. */
  showInk(pageId: string): void {
    this.#alsoShown.set(pageId, (this.#alsoShown.get(pageId) ?? 0) + 1);
    this.#countOpened(pageId);
    if (this.#inkCaughtUp.has(pageId) || pageId === this.#shownPage) return;
    this.#queueInk(pageId);
    this.#pullNextInk();
    if (this.#store) this.#changed();
  }

  /** Stops showing a page's ink in one of the places `showInk` showed it. Once it's shown nowhere,
   *  the device stops keeping the strokes the household sends for it, unless it keeps the page's ink
   *  between launches, and doesn't pull it on connecting again. */
  hideInk(pageId: string): void {
    const shown = this.#alsoShown.get(pageId) ?? 0;
    if (shown > 1) this.#alsoShown.set(pageId, shown - 1);
    else this.#alsoShown.delete(pageId);
  }

  #countOpened(pageId: string): void {
    if (!this.#store || this.#pageGone(pageId)) return;
    const at = Date.now();
    this.#opened.set(pageId, at);
    this.#store.keepOpened(pageId, at);
    this.#updateKeptPages();
  }

  #queueInk(pageId: string): void {
    if (pageId !== this.#inkPulling && !this.#inkQueue.includes(pageId)) {
      this.#inkQueue.push(pageId);
    }
  }

  /** Adds a stroke drawn on a page, with the page if nobody has put anything on it yet, and
   *  returns its id. Its samples are given as values, or as already encoded. */
  addStroke(
    pageId: string,
    stroke: {
      drawnAt: number;
      input: Input;
      tool: Tool;
      colour: number;
      size: number;
      samples: StrokeSamples | Uint8Array;
    },
  ): string {
    const strokeId = newId();
    const { drawnAt, samples, input, tool, colour, size } = stroke;
    this.#make("drawing", ...this.#creatingPage(pageId), {
      case: "strokeAdd",
      value: {
        strokeId,
        pageId,
        drawnAt: timestampFromMs(Math.round(drawnAt)),
        input,
        tool,
        colour,
        size,
        samples: samples instanceof Uint8Array ? samples : encodeSamples(samples),
      },
    });
    return strokeId;
  }

  /** Erases whole strokes, such as every stroke one pass of the eraser crossed, together. */
  eraseStrokes(strokeIds: readonly string[]): void {
    const erases: ChangeInit[] = [];
    for (let start = 0; start < strokeIds.length; start += eraseLimit) {
      const ids = strokeIds.slice(start, start + eraseLimit);
      erases.push({ case: "strokeErase", value: { strokeIds: ids } });
    }
    if (erases.length > 0) this.#make("erasing", ...erases);
  }

  #connected(): boolean {
    return ["catching-up", "up-to-date", "frozen"].includes(this.#status);
  }

  #pullInk(pageId: string, cursor = this.#inkCursors.get(pageId) ?? 0n): void {
    if (!this.#connected()) return;
    this.#inkPulling = pageId;
    this.#send({ case: "pull", value: { pageId, cursor } });
  }

  #pullNextInk(): void {
    if (!this.#connected() || this.#inkPulling) return;
    const next = this.#inkQueue.shift();
    if (next) this.#pullInk(next);
  }

  #shows(pageId: string): boolean {
    return pageId === this.#shownPage || this.#alsoShown.has(pageId);
  }

  #receivesInk(pageId: string): boolean {
    return this.#shows(pageId) || (this.#store !== undefined && this.#keptPages.has(pageId));
  }

  #keepsInk(pageId: string): boolean {
    if (this.#pageGone(pageId)) return false;
    return !this.#store || this.#receivesInk(pageId);
  }

  #pageGone(pageId: string): boolean {
    return !this.#pages.has(pageId) && this.#deleted.has(`page ${pageId}`);
  }

  #forgetInkOf(pageIds: ReadonlySet<string>): void {
    for (const [id, { stroke }] of this.#strokes) {
      if (pageIds.has(stroke.pageId)) this.#strokes.delete(id);
    }
    for (const pageId of pageIds) {
      this.#inkCursors.delete(pageId);
      this.#inkCaughtUp.delete(pageId);
      this.#opened.delete(pageId);
    }
    this.#inkQueue = this.#inkQueue.filter((pageId) => !pageIds.has(pageId));
    this.#store?.forgetPages([...pageIds]);
    this.#updateKeptPages();
    this.#pullNextInk();
  }

  #setInkCursor(pageId: string, cursor: bigint): void {
    if (!this.#keepsInk(pageId)) return;
    this.#inkCursors.set(pageId, cursor);
    this.#store?.keepCursor(pageId, cursor);
  }

  #updateKeptPages(): void {
    if (!this.#store) return;
    const kept = keptPages({ today: this.#today(), opened: this.#opened });
    for (const pageId of [this.#shownPage, ...this.#alsoShown.keys()]) {
      if (pageId !== null) kept.add(pageId);
    }
    const dropped = new Set(
      [...this.#inkCursors.keys(), ...this.#opened.keys()].filter((pageId) => !kept.has(pageId)),
    );
    for (const [id, { stroke }] of this.#strokes) {
      if (kept.has(stroke.pageId)) continue;
      this.#strokes.delete(id);
      dropped.add(stroke.pageId);
    }
    for (const pageId of dropped) {
      this.#inkCursors.delete(pageId);
      this.#opened.delete(pageId);
      this.#inkCaughtUp.delete(pageId);
    }
    if (dropped.size > 0) this.#store.forgetPages([...dropped]);
    const added = [...kept].filter((pageId) => !this.#keptPages.has(pageId));
    this.#keptPages = kept;
    this.#inkQueue = this.#inkQueue.filter((pageId) => kept.has(pageId));
    if (!this.#connected()) return;
    for (const pageId of added) {
      if (pageId !== this.#inkPulling && !this.#inkQueue.includes(pageId)) {
        this.#inkQueue.push(pageId);
      }
    }
  }

  #orderAfter(groupId: string, after: string | null): string {
    const blocks = blocksIn(groupId, this.#state.textBlocks);
    const index = after === null ? -1 : blocks.findIndex(({ id }) => id === after);
    const before = index >= 0 ? (blocks[index]?.order ?? null) : null;
    const next = blocks.slice(index + 1).find(({ order }) => before === null || order > before);
    return orderBetween(before, next?.order ?? null);
  }

  #creatingPage(pageId: string, guides = this.guidesOf(pageId)): ChangeInit[] {
    if (this.#state.pages.has(pageId)) return [];
    const calendar = calendarPageOf(pageId);
    if (calendar) {
      const size = calendarPageSize(calendar);
      return [
        { case: "pageCreate", value: { pageId, kind: calendarPageKinds[calendar.kind], ...size } },
      ];
    }
    const [kind = "", id = ""] = pageId.split(":");
    if (kind === "item" && pageId === itemPageId(id)) {
      const value = { pageId, kind: PageKind.ITEM, itemId: id, ...pageSizeFor("item"), guides };
      const fresh = this.#state.items.has(id) ? undefined : this.#freshNotes.get(id);
      const note: ChangeInit[] = fresh
        ? [
            {
              case: "itemCreate",
              value: { itemId: id, kind: ItemKind.NOTE, spaceId: fresh.spaceId, title: "" },
            },
          ]
        : [];
      return [...note, { case: "pageCreate", value }];
    }
    return [];
  }

  /** Forgets the refused changes the state reports. */
  dismissProblems(): void {
    this.#problems = [];
    this.#changed();
  }

  #onCalendar(itemId: string, kind: StickerKind, onCalendar: OnCalendar): ChangeInit[] {
    return this.#calendarPlanner().plan(itemId, kind, onCalendar, this.#tickedDays(itemId));
  }

  #taskOn(item: Item | undefined, date: string): OnCalendar {
    return { kind: "task", date, time: item?.time ? minutesOf(item.time) : null };
  }

  #calendarPlanner() {
    const pages = new Map<string, PageSize>();
    for (const page of this.#state.pages.values()) {
      if (calendarPageOf(page.id)) pages.set(page.id, { width: page.width, height: page.height });
    }
    let stickers: PlacedSticker[] = [...this.#state.stickers.values()]
      .filter(({ occurrence }) => occurrence !== "")
      .map(placedSticker);
    const planned = new Map<string, readonly DayShowing[]>();
    const daysOf = (itemId: string): readonly DayShowing[] | null => {
      const known = planned.get(itemId);
      if (known) return known;
      const item = this.#state.items.get(itemId);
      return item ? daysShowing(onCalendarOf(item), localClock) : null;
    };
    return {
      plan: (
        itemId: string,
        kind: StickerKind,
        onCalendar: OnCalendar,
        kept: ReadonlySet<string>,
      ): ChangeInit[] => {
        const days = daysShowing(onCalendar, localClock);
        planned.set(itemId, days);
        const kindName = kind === StickerKind.EVENT ? "event" : "task";
        const plan = planCalendarStickers({
          itemId,
          kind: kindName,
          days,
          kept,
          stickers,
          pages,
          daysOf,
        });
        const changes: ChangeInit[] = [];
        for (const page of plan.pages) {
          pages.set(page.pageId, page.size);
          const value = { pageId: page.pageId, kind: PageKind.DAY, ...page.size };
          changes.push({ case: "pageCreate", value });
        }
        for (const { stickerId, pageId, x, y, occurrence } of plan.place) {
          const value = { stickerId, pageId, x, y, kind, itemId, occurrence };
          changes.push({ case: "stickerPlace", value });
        }
        for (const { stickerId, x, y, occurrence } of plan.move) {
          changes.push({ case: "stickerMove", value: { stickerId, x, y, occurrence } });
        }
        for (const stickerId of plan.remove) {
          changes.push({ case: "stickerRemove", value: { stickerId } });
        }
        const removed = new Set(plan.remove);
        const touched = new Set([
          ...days.map(({ date }) => dayPageId(date)),
          ...stickers.filter(({ id }) => removed.has(id)).map(({ pageId }) => pageId),
        ]);
        stickers = afterPlan(stickers, { id: itemId, kind: kindName }, plan);
        for (const pageId of touched) {
          const size = pages.get(pageId);
          if (!size || !takesCalendarStickers(pageId)) continue;
          for (const { sticker, spot } of layOutDayPage(pageId, size, stickers, daysOf)) {
            if (!this.#state.items.has(sticker.itemId)) continue;
            const { x, y } = spot;
            changes.push({ case: "stickerMove", value: { stickerId: sticker.id, x, y } });
            stickers = stickers.map((each) => (each === sticker ? { ...each, ...spot } : each));
          }
        }
        return changes;
      },
    };
  }

  #tickedDays(itemId: string): Set<string> {
    const days = new Set<string>();
    if (!this.#state.items.get(itemId)?.repeat) return days;
    for (const { itemId: ticked, occurrence } of this.#state.completions.values()) {
      if (ticked === itemId && occurrence !== "") days.add(occurrence);
    }
    return days;
  }

  #moveToSpace(itemId: string, spaceId: string): void {
    const item = this.#state.items.get(itemId);
    if (!item || item.spaceId === spaceId) return;
    const takeOut: ChangeInit[] = item.parentId
      ? [{ case: "itemSetParent", value: { itemId, parentId: "" } }]
      : [];
    const removals = this.#placedStickers(item).map(
      ({ id }): ChangeInit => ({ case: "stickerRemove", value: { stickerId: id } }),
    );
    const move: ChangeInit = { case: "itemMove", value: { itemId, spaceId } };
    this.#make(`moving “${titleOf(item)}”`, ...takeOut, move, ...removals);
  }

  #placedStickers(item: Item): Sticker[] {
    if (!item.parentId) return [];
    const parentPage = itemPageId(item.parentId);
    return [...this.#state.stickers.values()].filter(
      ({ itemId, pageId }) => itemId === item.id && pageId === parentPage,
    );
  }

  #puttingUnder(item: Item, parentId: string | null, layout?: Layout): ChangeInit[] {
    const itemId = item.id;
    const set: ChangeInit = { case: "itemSetParent", value: { itemId, parentId: parentId ?? "" } };
    const peeled = this.#placedStickers(item);
    if (layout) {
      const gone = new Set(peeled.map(({ id }) => id));
      layout.stickers = layout.stickers.filter(({ id }) => !gone.has(id));
    }
    const removals = peeled.map(
      ({ id }): ChangeInit => ({ case: "stickerRemove", value: { stickerId: id } }),
    );
    const parent = parentId === null ? undefined : this.#state.items.get(parentId);
    const placing =
      parent?.kind !== ItemKind.NOTE || this.#isStuckOn(itemPageId(parent.id), itemId, layout)
        ? []
        : this.#stickOnBody(parent.id, itemId, stickerKindOf(item), layout);
    return [set, ...removals, ...placing];
  }

  #clearingUnder(item: Item, under: ItemsUnderDeleted): ChangeInit[] {
    if (under === "delete") {
      return itemsUnder(item.id, this.#state.items.values())
        .reverse()
        .map((id): ChangeInit => ({ case: "itemDelete", value: { itemId: id } }));
    }
    const target = under === "move-up" && item.parentId ? item.parentId : null;
    if (target !== null && !this.#state.items.has(target)) return [];
    const layout = this.#layout();
    return this.#childrenOf(item).flatMap((child) => this.#puttingUnder(child, target, layout));
  }

  #hasAnythingToLose(itemId: string): boolean {
    const { items, completions, stickers, listLines } = this.#state;
    const item = items.get(itemId);
    if (item?.date !== "") return true;
    const holds = <T extends { itemId?: string; parentId?: string }>(
      rows: Iterable<T>,
      key: "itemId" | "parentId",
    ) => {
      for (const row of rows) if (row[key] === itemId) return true;
      return false;
    };
    return (
      holds(completions.values(), "itemId") ||
      holds(stickers.values(), "itemId") ||
      holds(items.values(), "parentId") ||
      holds(listLines.values(), "parentId")
    );
  }

  #documentChange(parent: Item, change: DocumentChange): ChangeInit[] {
    const { spaceId } = parent;
    const parentId = parent.id;
    switch (change.kind) {
      case "describe":
        return [
          {
            case: "itemSetDescription",
            value: { itemId: parentId, description: change.description },
          },
        ];
      case "addLine": {
        const { lineId, position, markdown } = change;
        return [
          { case: "listLineCreate", value: { lineId, spaceId, parentId, position, markdown } },
        ];
      }
      case "editLine":
        return [
          { case: "listLineEdit", value: { lineId: change.lineId, markdown: change.markdown } },
        ];
      case "moveLine": {
        const { lineId, position } = change;
        return [{ case: "listLineMove", value: { lineId, parentId, position } }];
      }
      case "deleteLine":
        return [{ case: "listLineDelete", value: { lineId: change.lineId } }];
      case "addTask": {
        const { itemId, position, title } = change;
        return [
          { case: "itemCreate", value: { itemId, kind: ItemKind.TASK, spaceId, title } },
          { case: "itemSetParent", value: { itemId, parentId } },
          { case: "itemSetPosition", value: { itemId, position } },
        ];
      }
      case "retitle":
        return [{ case: "itemSetTitle", value: { itemId: change.itemId, title: change.title } }];
      case "moveItem":
        return [
          { case: "itemSetPosition", value: { itemId: change.itemId, position: change.position } },
        ];
      case "deleteTask":
        return [{ case: "itemDelete", value: { itemId: change.itemId } }];
      case "lineToTask":
        return [{ case: "listLineToTask", value: { lineId: change.lineId, title: change.title } }];
      case "taskToLine": {
        const { itemId, markdown } = change;
        return [{ case: "taskToListLine", value: { itemId, markdown } }];
      }
    }
  }

  #isStuckOn(pageId: string, itemId: string, layout?: Layout): boolean {
    const stickers = layout?.stickers ?? this.#state.stickers.values();
    for (const sticker of stickers) {
      if (sticker.pageId === pageId && sticker.itemId === itemId) return true;
    }
    return false;
  }

  #childrenOf(item: Item): Item[] {
    return [...this.#state.items.values()]
      .filter(({ parentId }) => parentId === item.id)
      .sort(byPosition);
  }

  #layout(): Layout {
    return { pages: new Map(this.#state.pages), stickers: [...this.#state.stickers.values()] };
  }

  #stickOnBody(parentId: string, itemId: string, kind: StickerKind, layout?: Layout): ChangeInit[] {
    const pages = layout?.pages ?? this.#state.pages;
    const stickers = layout?.stickers ?? this.#state.stickers.values();
    const pageId = itemPageId(parentId);
    const size = pageSizeFor("item");
    const spot = spotOnPage(pageId, kind, pages, stickers, size, this.#limitsOn(pageId, layout));
    const changes: ChangeInit[] = [];
    if (spot.isNewPage) {
      const guides = this.guidesOf(pageId);
      const value = { pageId, kind: PageKind.ITEM, itemId: parentId, ...size, guides };
      changes.push({ case: "pageCreate", value });
      layout?.pages.set(pageId, create(PageSchema, { id: pageId, ...value }));
    }
    const sticker = { stickerId: newId(), pageId, ...spot.at, itemId, kind };
    changes.push({ case: "stickerPlace", value: sticker });
    layout?.stickers.push(create(StickerSchema, { id: sticker.stickerId, ...sticker }));
    return changes;
  }

  #creatingNotePage(task: Item, layout: Layout): ChangeInit[] {
    const pageId = itemPageId(task.id);
    const pages = notebookPages(this.#state, task.spaceId);
    const guides = guidesBefore(pages, pages.length, this.#state.pages);
    const creating = this.#creatingPage(pageId, guides);
    if (creating.length > 0) {
      const page = { id: pageId, kind: PageKind.ITEM, itemId: task.id, ...pageSizeFor("item") };
      layout.pages.set(pageId, create(PageSchema, { ...page, guides }));
    }
    return creating;
  }

  #writingOnNotePage(task: Item, lines: readonly ListLine[], layout: Layout): ChangeInit[] {
    if (lines.length === 0) return [];
    const pageId = itemPageId(task.id);
    const size = pageSizeFor("item");
    const width = (layout.pages.get(pageId) ?? size).width - 2 * pageMargin;
    const limits = this.#limitsOn(pageId, layout);
    const { y } = spotOnPage(
      pageId,
      StickerKind.TASK,
      layout.pages,
      layout.stickers,
      size,
      limits,
    ).at;
    const group = create(TextGroupSchema, { id: newId(), pageId, x: pageMargin, y, width });
    let order: string | null = null;
    const blocks = lines.map(({ markdown }) => {
      order = orderBetween(order, null);
      return create(TextBlockSchema, { id: newId(), groupId: group.id, order, markdown });
    });
    const height = this.#textHeight(group, blocks);
    const { x } = group;
    layout.writing?.push({ pageId, box: { x, y, width, height } });
    return [
      { case: "textGroupCreate", value: { groupId: group.id, pageId, x, y, width } },
      ...blocks.map(
        ({ id, groupId, order, markdown }): ChangeInit => ({
          case: "textBlockCreate",
          value: { blockId: id, groupId, order, markdown },
        }),
      ),
    ];
  }

  #limitsOn(pageId: string, layout?: Layout): SpotLimits {
    const { strokes, textGroups, textBlocks } = this.#state;
    const ink = [...strokes.values()].filter((stroke) => stroke.pageId === pageId).map(boundsOf);
    const text = groupsOn(pageId, textGroups).flatMap((group) => {
      const blocks = blocksIn(group.id, textBlocks);
      if (blocks.length === 0) return [];
      const height = this.#textHeight(group, blocks);
      return [{ x: group.x, y: group.y, width: group.width, height }];
    });
    const pending = (layout?.writing ?? []).filter((each) => each.pageId === pageId);
    const writing = [...ink, ...text, ...pending.map(({ box }) => box)];
    return { top: this.#belowHead(pageId, layout), writing };
  }

  #belowHead(pageId: string, layout?: Layout): number | undefined {
    const [, id = ""] = pageId.split(":");
    if (pageId !== itemPageId(id)) return undefined;
    const note =
      this.#state.items.get(id)?.kind === ItemKind.NOTE ||
      this.#freshNotes.has(id) ||
      layout?.notes?.has(id) === true;
    return note ? noteHeadRoom : undefined;
  }

  #make(describe: string, ...changes: ChangeInit[]): void {
    const at = timestampFromMs(Date.now());
    const actionId = changes.length > 1 ? newId() : "";
    const made = changes.map((change) =>
      create(ChangeSchema, { changeId: newId(), at, actionId, change }),
    );
    for (const change of made) this.#pending.push({ change, describe });
    this.#unsent?.keep(
      made.map((change) => ({
        changeId: change.changeId,
        encoded: toBinary(ChangeSchema, change),
        describe,
      })),
    );
    this.#pushUnsent();
    this.#changed();
  }

  #open(): void {
    this.#status = "connecting";
    this.#changed();
    const events: ConnectionEvents = {
      opened: () => {
        if (this.#connection === connection) this.#heard();
      },
      received: (data) => {
        if (this.#connection === connection) this.#receive(data);
      },
      closed: (code) => {
        if (this.#connection === connection) this.#closed(code);
      },
    };
    const connection = this.#connect(events);
    this.#connection = connection;
    this.#heard();
    clearInterval(this.#keepAliveTimer);
    this.#keepAliveTimer = setInterval(() => this.#keepAlive(), keepAliveInterval);
  }

  #keepAlive(): void {
    if (Date.now() - this.#lastHeard > silenceLimit) {
      this.#closed(0);
      return;
    }
    if (this.#status !== "connecting") this.#connection?.send("ping");
  }

  #heard(): void {
    this.#lastHeard = Date.now();
  }

  #receive(data: Uint8Array | string): void {
    this.#heard();
    if (typeof data === "string") return;
    const { message } = fromBinary(HouseholdMessageSchema, data);
    if (this.live.receive(message)) return;
    switch (message.case) {
      case "welcome": {
        const { memberId } = message.value;
        if (memberId !== "" && memberId !== this.#memberId) {
          this.#stopped = true;
          this.#disconnect();
          this.#status = "another-member";
          break;
        }
        this.#attempts = 0;
        this.#whyFrozen = null;
        if (message.value.generation !== this.#generation) {
          this.#startOver(message.value.generation);
        }
        this.#status = "catching-up";
        this.#send({ case: "pull", value: { cursor: this.#cursor } });
        this.#updateKeptPages();
        this.#inkQueue = [
          this.#shownPage,
          ...this.#alsoShown.keys(),
          ...(this.#store ? this.#keptPages : []),
        ].filter(
          (pageId, index, pages): pageId is string =>
            pageId !== null && pages.indexOf(pageId) === index,
        );
        this.#pullNextInk();
        this.#pushUnsent();
        this.live.connected();
        break;
      }
      case "frozen":
        this.#whyFrozen = message.value.why;
        if (this.#status === "up-to-date") this.#status = "frozen";
        this.live.disconnected();
        break;
      case "pullReply":
        if (message.value.pageId !== "") {
          this.#receiveInk(message.value);
          if (message.value.rows.length === 0 && !this.#store) return;
          break;
        }
        this.#apply(message.value.rows);
        if (message.value.done) {
          this.#caughtUp = true;
          this.#spacesBefore.clear();
          this.#cursor = message.value.cursor;
          this.#store?.keepCursor("", this.#cursor);
          this.#status = this.#whyFrozen === null ? "up-to-date" : "frozen";
          this.#updateKeptPages();
          this.#pullNextInk();
        } else {
          this.#send({ case: "pull", value: { cursor: message.value.cursor } });
        }
        break;
      case "updates": {
        const { rows } = message.value;
        const ink = this.#pagesOfInk(rows);
        this.#apply(rows);
        const cursor = this.#cursor;
        if (this.#status === "up-to-date") {
          for (const { seq } of rows) if (seq > this.#cursor) this.#cursor = seq;
        }
        if (this.#cursor !== cursor) this.#store?.keepCursor("", this.#cursor);
        this.#caughtUpWithInk(ink);
        break;
      }
      case "committed": {
        const reported = new Set<string>();
        this.#unsent?.forget(message.value.results.map(({ changeId }) => changeId));
        for (const { changeId, result } of message.value.results) {
          const pending = this.#pending.find(({ change }) => change.changeId === changeId);
          this.#pending = this.#pending.filter((each) => each !== pending);
          if (pending && result.case === "seq") this.#keepOwnInk(pending.change, result.value);
          if (!pending || result.case !== "refused") continue;
          const { actionId } = pending.change;
          if (reported.has(actionId)) continue;
          if (actionId !== "") reported.add(actionId);
          this.#problems.push(`Couldn't save ${pending.describe}: ${result.value.reason}`);
        }
        this.#settlePictures();
        break;
      }
    }
    this.#sendPictures();
    this.#changed();
  }

  #startOver(generation: string): void {
    for (const rows of Object.values(this.#rowsOfKind)) rows.clear();
    this.#deleted.clear();
    this.#inkCursors.clear();
    this.#inkCaughtUp.clear();
    this.#cursor = 0n;
    this.#generation = generation;
    this.#store?.startOver(generation);
  }

  #receiveInk({ pageId, rows, cursor, done }: PullReply): void {
    this.#apply(rows, "pull");
    if (done && this.#keepsInk(pageId)) {
      this.#setInkCursor(pageId, cursor);
      this.#inkCaughtUp.add(pageId);
    }
    const wanted = !done && this.#receivesInk(pageId);
    if (pageId === this.#inkPulling) {
      if (wanted) {
        this.#pullInk(pageId, cursor);
        return;
      }
      this.#inkPulling = null;
    } else if (wanted) {
      this.#queueInk(pageId);
    }
    this.#pullNextInk();
  }

  #pagesOfInk(rows: Row[]): { row: Row; pageId: string }[] {
    return rows.flatMap((row) => {
      if (row.row.case === "stroke") return [{ row, pageId: row.row.value.pageId }];
      if (row.row.case !== "deleted" || row.row.value.kind !== RowKind.STROKE) return [];
      const pageId = this.#strokes.get(row.row.value.id)?.stroke.pageId;
      return pageId === undefined ? [] : [{ row, pageId }];
    });
  }

  #caughtUpWithInk(ink: { row: Row; pageId: string }[]): void {
    for (const { row, pageId } of ink) {
      if (row.row.case === "stroke" && !this.#receivesInk(pageId)) {
        this.#inkCaughtUp.delete(pageId);
      } else if (this.#inkCaughtUp.has(pageId) && row.seq > (this.#inkCursors.get(pageId) ?? 0n)) {
        this.#setInkCursor(pageId, row.seq);
      }
    }
  }

  #keepOwnInk({ change }: Change, seq: bigint): void {
    if (change.case === "strokeAdd") {
      const { strokeId } = change.value;
      if ((this.#strokes.get(strokeId)?.seq ?? -1n) >= seq) return;
      const stroke = strokeOf(change.value, this.#memberId);
      this.#apply([create(RowSchema, { seq, row: { case: "stroke", value: stroke } })], "own");
    } else if (change.case === "strokeErase") {
      const erased = change.value.strokeIds
        .filter((id) => (this.#strokes.get(id)?.seq ?? seq) < seq)
        .map((id) =>
          create(RowSchema, {
            seq,
            row: { case: "deleted", value: { kind: RowKind.STROKE, id } },
          }),
        );
      this.#apply(erased, "own");
    }
  }

  #apply(rows: Row[], from: "household" | "pull" | "own" | "store" = "household"): void {
    const gonePages = new Set<string>();
    for (const received of rows) {
      const { seq, row } = received;
      const key = keyOf(row);
      if (!key) continue;
      if (row.case === "stroke" && !this.#takesStroke(row.value.pageId, from)) continue;
      const known = this.#rowsOfKind[key.kind];
      if (!this.#isNewer(key.kind, key.id, seq, known)) continue;
      switch (row.case) {
        case "member":
          this.#members.set(key.id, { seq, member: row.value });
          break;
        case "space":
          this.#spaces.set(key.id, { seq, space: row.value });
          break;
        case "page":
          this.#pages.set(key.id, { seq, page: row.value });
          break;
        case "item":
          this.#items.set(key.id, { seq, item: row.value });
          break;
        case "sticker": {
          this.#stickers.set(key.id, { seq, sticker: row.value });
          const { imageId, imageWidth: width, imageHeight: height } = row.value;
          if (imageId !== "" && width > 0) this.#imageSizes.set(imageId, { width, height });
          break;
        }
        case "completion":
          this.#completions.set(key.id, { seq, completion: row.value });
          break;
        case "debtStatement":
          this.#debtStatements.set(key.id, { seq, statement: row.value });
          break;
        case "budgetDraft":
          this.#budgetDrafts.set(key.id, { seq, draft: row.value });
          break;
        case "budgetDraftChange":
          this.#budgetDraftChanges.set(key.id, { seq, change: row.value });
          break;
        case "budgetVersion":
          this.#budgetVersions.set(key.id, { seq, version: row.value });
          break;
        case "listLine":
          this.#listLines.set(key.id, { seq, line: row.value });
          break;
        case "googleConnection":
          this.#googleConnections.set(key.id, { seq, connection: row.value });
          break;
        case "otherCalendar":
          this.#otherCalendars.set(key.id, { seq, calendar: row.value });
          break;
        case "otherEvent":
          this.#otherEvents.set(key.id, { seq, event: row.value });
          break;
        case "textGroup":
          this.#textGroups.set(key.id, { seq, group: row.value });
          break;
        case "textBlock":
          this.#textBlocks.set(key.id, { seq, block: row.value });
          break;
        case "stroke":
          this.#strokes.set(key.id, { seq, stroke: row.value });
          break;
        case "deleted":
          known.delete(key.id);
          this.#deleted.set(`${key.kind} ${key.id}`, seq);
          if (key.kind === "page") gonePages.add(key.id);
          break;
      }
      if (from === "store" || !this.#store) continue;
      if (row.case === "deleted") this.#store.forgetRow(key.kind, key.id);
      else {
        const pageId = row.case === "stroke" ? row.value.pageId : null;
        this.#store.keepRow({ ...key, pageId, row: received });
      }
    }
    if (gonePages.size > 0) this.#forgetInkOf(gonePages);
  }

  #takesStroke(pageId: string, from: "household" | "pull" | "own" | "store"): boolean {
    if (from === "store") return true;
    return from === "household" ? this.#receivesInk(pageId) : this.#keepsInk(pageId);
  }

  #isNewer(kind: string, id: string, seq: bigint, rows: Map<string, { seq: bigint }>): boolean {
    const known = rows.get(id)?.seq ?? this.#deleted.get(`${kind} ${id}`) ?? -1n;
    return seq >= known;
  }

  #pushUnsent(): void {
    if (this.#status !== "catching-up" && this.#status !== "up-to-date") return;
    if (this.#restored !== "done" || this.#whyFrozen !== null) return;
    const held = this.#heldFor((imageId) => this.#waitsToUpload(imageId));
    this.#sendPictures();
    for (;;) {
      const unsent = nextPush(this.#pending.filter((each) => !each.pushId && !held.has(each)));
      if (unsent.length === 0) return;
      const pushId = newId();
      for (const pending of unsent) pending.pushId = pushId;
      const changes = unsent.map(({ change }) => change);
      this.#send({ case: "push", value: { pushId, changes } });
      this.live.pagesMade(itemPagesMadeBy(changes));
    }
  }

  #send(message: MessageInitShape<typeof DeviceMessageSchema>["message"]): void {
    this.#connection?.send(toBinary(DeviceMessageSchema, create(DeviceMessageSchema, { message })));
  }

  #closed(code: number): void {
    this.#disconnect();
    if (code === signedOutCloseCode) {
      this.#stopped = true;
      this.#status = "signed-out";
    } else {
      this.#status = "offline";
      if (!this.#stopped) {
        const delay = Math.min(1000 * 2 ** this.#attempts, longestReconnectDelay);
        this.#attempts += 1;
        this.#reconnectTimer = setTimeout(() => this.#open(), delay);
      }
    }
    this.#changed();
  }

  #disconnect(): void {
    this.#drop();
    this.#whyFrozen = null;
    this.#inkQueue = [];
    this.#inkPulling = null;
    this.#inkCaughtUp.clear();
    for (const pending of this.#pending) pending.pushId = undefined;
  }

  #drop(): void {
    clearInterval(this.#keepAliveTimer);
    const connection = this.#connection;
    this.#connection = null;
    connection?.close();
    this.live.disconnected();
  }

  #changed(): void {
    this.#keepSpaces();
    this.#keepPictures();
    this.#state = this.#currentState();
    for (const listener of this.#listeners) listener();
  }

  #keepSpaces(): void {
    if (!this.#keptSpaces || this.#status !== "up-to-date") return;
    const received = [...this.#spaces].map(([id, { seq }]) => `${id} ${seq}`).join();
    if (received === this.#spacesKept) return;
    this.#spacesKept = received;
    this.#keptSpaces.keep([...this.#spaces.values()].map(({ space }) => space));
  }

  #currentState(): SyncState {
    const spaces = new Map(this.#spacesBefore);
    for (const [id, { space }] of this.#spaces) spaces.set(id, space);
    const pages = new Map([...this.#pages].map(([id, { page }]) => [id, page]));
    const items = new Map([...this.#items].map(([id, { item }]) => [id, item]));
    const stickers = new Map([...this.#stickers].map(([id, { sticker }]) => [id, sticker]));
    const completions = new Map(
      [...this.#completions].map(([id, { completion }]) => [id, completion]),
    );
    const debtStatements = new Map(
      [...this.#debtStatements].map(([id, { statement }]) => [id, statement]),
    );
    const textGroups = new Map([...this.#textGroups].map(([id, { group }]) => [id, group]));
    const textBlocks = new Map([...this.#textBlocks].map(([id, { block }]) => [id, block]));
    const strokes = new Map([...this.#strokes].map(([id, { stroke }]) => [id, stroke]));
    const listLines = new Map([...this.#listLines].map(([id, { line }]) => [id, line]));
    const drafts = new Map([...this.#budgetDrafts].map(([id, { draft }]) => [id, draft]));
    const draftChanges = new Map(
      [...this.#budgetDraftChanges].map(([id, { change }]) => [id, change]),
    );
    const versions = new Map([...this.#budgetVersions].map(([id, { version }]) => [id, version]));
    const drafting = { spaces, items, listLines, debtStatements, drafts, draftChanges, versions };
    const atEnd = (spaceId: string, parentId: string, except: string) =>
      positionAtEnd(
        [...items.values(), ...listLines.values()]
          .filter((each) => each.spaceId === spaceId && each.parentId === parentId)
          .filter(({ id }) => id !== except)
          .map(({ position }) => position),
      );
    const linesUnder = (itemIds: ReadonlySet<string>) =>
      [...listLines.values()].filter(({ parentId }) => itemIds.has(parentId));
    const deleteGroup = (groupId: string) => {
      textGroups.delete(groupId);
      for (const [id, block] of textBlocks) if (block.groupId === groupId) textBlocks.delete(id);
    };
    for (const { change } of this.#pending) {
      const { at } = change;
      const writtenOn = pagesWrittenOn(change.change, {
        stickers,
        textGroups,
        textBlocks,
        strokes,
      });
      switch (change.change.case) {
        case "spaceCreate": {
          const { spaceId, kind, name, colour } = change.change.value;
          const ownerId = kind === SpaceKind.PERSONAL ? this.#memberId : "";
          if (!spaces.has(spaceId)) {
            const numbered = freeSpaceName(name, namesOf(spaces.values()));
            const shown = [...spaces.values()].filter(({ archived }) => !archived);
            const given = isSpaceColour(colour)
              ? colour
              : defaultSpaceColour(shown.map((space) => space.colour));
            spaces.set(
              spaceId,
              create(SpaceSchema, {
                id: spaceId,
                kind,
                ownerId,
                name: numbered,
                colour: given,
                showDone: true,
              }),
            );
          }
          break;
        }
        case "spaceSetColour": {
          const { spaceId, colour } = change.change.value;
          const space = spaces.get(spaceId);
          if (space) spaces.set(spaceId, { ...space, colour });
          break;
        }
        case "spaceSetShowDone": {
          const { spaceId, showDone } = change.change.value;
          const space = spaces.get(spaceId);
          if (space) spaces.set(spaceId, { ...space, showDone });
          break;
        }
        case "spaceRename": {
          const { spaceId, name } = change.change.value;
          const space = spaces.get(spaceId);
          if (space) spaces.set(spaceId, { ...space, name });
          break;
        }
        case "spaceSetArchived": {
          const { spaceId, archived } = change.change.value;
          const space = spaces.get(spaceId);
          if (space) spaces.set(spaceId, { ...space, archived });
          break;
        }
        case "pageCreate": {
          const { pageId, kind, itemId, width, height } = change.change.value;
          if (!pages.has(pageId)) {
            const guides =
              kind === PageKind.ITEM ? guidesNamed(change.change.value.guides) : "blank";
            const page = { id: pageId, kind, itemId, width, height, guides };
            pages.set(pageId, create(PageSchema, page));
          }
          break;
        }
        case "pageSetGuides": {
          const { pageId, guides } = change.change.value;
          const page = pages.get(pageId);
          if (page?.kind === PageKind.ITEM) pages.set(pageId, { ...page, guides });
          break;
        }
        case "itemCreate": {
          const { itemId, kind, spaceId, title, description, date } = change.change.value;
          if (!items.has(itemId)) {
            const { startsOn, endsOn, startsAt, endsAt } = change.change.value;
            const time = { startsOn, endsOn, startsAt, endsAt };
            const { budgetKind, amount, paidByHand, repeat } = change.change.value;
            const budgeted =
              kind === ItemKind.BUDGET
                ? { budgetKind, amount, paidByHand, repeat, repeatFrom: RepeatFromKind.SCHEDULE }
                : {};
            const item = {
              id: itemId,
              kind,
              spaceId,
              title,
              description,
              date,
              ...time,
              ...budgeted,
            };
            const created = { createdBy: this.#memberId, createdAt: at };
            const position = atEnd(spaceId, "", itemId);
            items.set(itemId, create(ItemSchema, { ...item, ...created, position }));
          }
          break;
        }
        case "stickerPlace": {
          const { stickerId, pageId, x, y, kind, itemId, occurrence, imageId, caption } =
            change.change.value;
          if (!stickers.has(stickerId) && !this.#deleted.has(`sticker ${stickerId}`)) {
            const shape = this.#imageSizes.get(imageId);
            const image = {
              imageId,
              caption,
              imageWidth: shape?.width,
              imageHeight: shape?.height,
            };
            const sticker = { id: stickerId, pageId, x, y, kind, itemId, occurrence, ...image };
            const placed = { placedAt: at, placedBy: this.#memberId };
            stickers.set(stickerId, create(StickerSchema, { ...sticker, ...placed }));
          }
          break;
        }
        case "stickerMove": {
          const { stickerId, x, y, occurrence } = change.change.value;
          const sticker = stickers.get(stickerId);
          if (sticker) {
            const day = occurrence === "" ? sticker.occurrence : occurrence;
            const placed = { placedAt: at, placedBy: this.#memberId };
            stickers.set(stickerId, { ...sticker, x, y, occurrence: day, ...placed });
          }
          break;
        }
        case "stickerRemove":
          stickers.delete(change.change.value.stickerId);
          break;
        case "pageDelete": {
          const { pageId } = change.change.value;
          pages.delete(pageId);
          for (const [id, sticker] of stickers) if (sticker.pageId === pageId) stickers.delete(id);
          for (const [id, group] of textGroups) if (group.pageId === pageId) deleteGroup(id);
          for (const [id, stroke] of strokes) if (stroke.pageId === pageId) strokes.delete(id);
          break;
        }
        case "itemSetTitle": {
          const { itemId, title } = change.change.value;
          const item = items.get(itemId);
          if (item) items.set(itemId, { ...item, title });
          break;
        }
        case "itemSetDescription": {
          const { itemId, description } = change.change.value;
          const item = items.get(itemId);
          if (item) items.set(itemId, { ...item, description });
          break;
        }
        case "itemSetDate": {
          const { itemId, date } = change.change.value;
          const item = items.get(itemId);
          if (item) items.set(itemId, { ...item, date, ...(date === "" ? { time: "" } : {}) });
          break;
        }
        case "itemSetTime": {
          const { itemId, time } = change.change.value;
          const item = items.get(itemId);
          if (item && (item.date !== "" || time === "")) items.set(itemId, { ...item, time });
          break;
        }
        case "eventSetTime": {
          const { itemId, startsOn, endsOn, startsAt, endsAt } = change.change.value;
          const item = items.get(itemId);
          if (item) items.set(itemId, { ...item, startsOn, endsOn, startsAt, endsAt });
          break;
        }
        case "itemSetRepeat": {
          const { itemId, repeat, repeatFrom } = change.change.value;
          const item = items.get(itemId);
          if (item) items.set(itemId, { ...item, repeat, repeatFrom });
          break;
        }
        case "itemSetKind": {
          const { itemId, kind, startsOn, endsOn, startsAt, endsAt } = change.change.value;
          const item = items.get(itemId);
          if (!item || item.kind !== ItemKind.TASK) break;
          const cleared = { kind, time: "", repeat: "", repeatFrom: RepeatFromKind.UNSPECIFIED };
          const timed = { ...item, ...cleared, startsOn, endsOn, startsAt, endsAt };
          const time = kind === ItemKind.EVENT ? eventTimeOf(timed) : null;
          items.set(itemId, { ...timed, date: time ? dayOf(time) : "" });
          const stickerKind = stickerKindOf(timed);
          for (const [id, sticker] of stickers) {
            if (sticker.itemId === itemId) stickers.set(id, { ...sticker, kind: stickerKind });
          }
          break;
        }
        case "itemMove": {
          const { itemId, spaceId } = change.change.value;
          const moved = items.get(itemId);
          if (!moved || moved.spaceId === spaceId) break;
          const under = itemsUnder(itemId, items.values());
          for (const id of under) {
            const item = items.get(id);
            if (item) items.set(id, { ...item, spaceId });
          }
          for (const line of linesUnder(new Set([itemId, ...under]))) {
            listLines.set(line.id, { ...line, spaceId });
          }
          const position = atEnd(spaceId, moved.parentId, itemId);
          items.set(itemId, { ...moved, spaceId, position });
          break;
        }
        case "itemSetPosition": {
          const { itemId, position } = change.change.value;
          const item = items.get(itemId);
          if (item) items.set(itemId, { ...item, position });
          break;
        }
        case "itemSetAmount": {
          const { itemId, amount } = change.change.value;
          const item = items.get(itemId);
          if (item?.kind === ItemKind.BUDGET) items.set(itemId, { ...item, amount });
          break;
        }
        case "itemSetPaidByHand": {
          const { itemId, paidByHand } = change.change.value;
          const item = items.get(itemId);
          const kind = item ? budgetKindName(item.budgetKind) : null;
          if (item && kind && canBePaidByHand(kind)) items.set(itemId, { ...item, paidByHand });
          break;
        }
        case "itemSetBudgetKind": {
          const { itemId, budgetKind, date } = change.change.value;
          const item = items.get(itemId);
          const kind = budgetKindName(budgetKind);
          if (item?.kind !== ItemKind.BUDGET || !kind) break;
          const paidByHand = canBePaidByHand(kind) && item.paidByHand;
          const due = hasDueDate(kind)
            ? { date: date === "" ? item.date : date }
            : { date: "", repeat: budgetRule, repeatFrom: RepeatFromKind.SCHEDULE };
          items.set(itemId, { ...item, budgetKind, paidByHand, ...due });
          break;
        }
        case "debtSetStatement": {
          const { statementId, itemId, on, balance, rate } = change.change.value;
          const fresh = !debtStatements.has(statementId);
          if (fresh && items.has(itemId) && !this.#deleted.has(`debtStatement ${statementId}`)) {
            const set = { setAt: at, setBy: this.#memberId };
            const statement = { id: statementId, itemId, on, balance, rate, ...set };
            debtStatements.set(statementId, create(DebtStatementSchema, statement));
          }
          break;
        }
        case "debtDeleteStatement":
          debtStatements.delete(change.change.value.statementId);
          break;
        case "itemSetParent": {
          const { itemId, parentId } = change.change.value;
          const item = items.get(itemId);
          const parent = items.get(parentId);
          if (!item || (parentId !== "" && !parent) || item.parentId === parentId) break;
          const spaceId = parent?.spaceId ?? item.spaceId;
          if (spaceId !== item.spaceId) {
            const under = itemsUnder(itemId, items.values());
            for (const id of under) {
              const moved = items.get(id);
              if (moved) items.set(id, { ...moved, spaceId });
            }
            for (const line of linesUnder(new Set([itemId, ...under]))) {
              listLines.set(line.id, { ...line, spaceId });
            }
          }
          const position = atEnd(spaceId, parentId, itemId);
          items.set(itemId, { ...item, spaceId, parentId, position });
          break;
        }
        case "itemDelete": {
          const { itemId } = change.change.value;
          items.delete(itemId);
          for (const line of linesUnder(new Set([itemId]))) listLines.delete(line.id);
          const itemPages = new Set(
            [...pages.values()].filter((page) => page.itemId === itemId).map(({ id }) => id),
          );
          for (const id of itemPages) pages.delete(id);
          for (const [id, sticker] of stickers) {
            if (sticker.itemId === itemId || itemPages.has(sticker.pageId)) stickers.delete(id);
          }
          for (const [id, completion] of completions) {
            if (completion.itemId === itemId) completions.delete(id);
          }
          for (const [id, statement] of debtStatements) {
            if (statement.itemId === itemId) debtStatements.delete(id);
          }
          for (const [id, group] of textGroups) if (itemPages.has(group.pageId)) deleteGroup(id);
          for (const [id, line] of listLines) if (line.parentId === itemId) listLines.delete(id);
          break;
        }
        case "taskTick": {
          const { completionId, itemId, occurrence, nextDate } = change.change.value;
          const done = [...completions.values()].some(
            (each) => each.itemId === itemId && each.occurrence === occurrence,
          );
          const item = items.get(itemId);
          if (!done && item && !this.#deleted.has(`completion ${completionId}`)) {
            const completion = { id: completionId, itemId, occurrence };
            const ticked = { doneAt: at, doneBy: this.#memberId };
            completions.set(completionId, create(CompletionSchema, { ...completion, ...ticked }));
            if (nextDate !== "") items.set(itemId, { ...item, date: nextDate });
          }
          break;
        }
        case "taskUntick": {
          const { itemId, occurrence } = change.change.value;
          for (const [id, completion] of completions) {
            if (completion.itemId === itemId && completion.occurrence === occurrence) {
              completions.delete(id);
              const item = items.get(itemId);
              if (item && occurrence !== "") items.set(itemId, { ...item, date: occurrence });
            }
          }
          break;
        }
        case "listLineCreate": {
          const { lineId, spaceId, parentId, position, markdown, budgetKind } = change.change.value;
          const fresh = !listLines.has(lineId) && !items.has(lineId);
          const under = parentId === "" || items.has(parentId);
          if (fresh && under && !this.#deleted.has(`listLine ${lineId}`)) {
            const created = { createdBy: this.#memberId, createdAt: at };
            const placed = { id: lineId, spaceId, parentId, position, budgetKind };
            const line = { ...placed, markdown, ...created };
            listLines.set(lineId, create(ListLineSchema, line));
          }
          break;
        }
        case "listLineEdit": {
          const { lineId, markdown } = change.change.value;
          const line = listLines.get(lineId);
          if (line) listLines.set(lineId, { ...line, markdown });
          break;
        }
        case "listLineMove": {
          const { lineId, parentId, position } = change.change.value;
          const line = listLines.get(lineId);
          const parent = items.get(parentId);
          if (line && (parentId === "" || parent?.spaceId === line.spaceId)) {
            listLines.set(lineId, { ...line, parentId, position });
          }
          break;
        }
        case "listLineDelete":
          listLines.delete(change.change.value.lineId);
          break;
        case "listLineToTask": {
          const { lineId, title } = change.change.value;
          const line = listLines.get(lineId);
          if (!line) break;
          listLines.delete(lineId);
          const { spaceId, parentId, position, createdBy, createdAt } = line;
          const task = { id: lineId, kind: ItemKind.TASK, spaceId, parentId, position, title };
          items.set(lineId, create(ItemSchema, { ...task, createdBy, createdAt }));
          break;
        }
        case "taskToListLine": {
          const { itemId, markdown } = change.change.value;
          const task = items.get(itemId);
          if (!task || task.kind !== ItemKind.TASK) break;
          items.delete(itemId);
          const { spaceId, parentId, position, createdBy, createdAt } = task;
          const line = { id: itemId, spaceId, parentId, position, markdown, createdBy, createdAt };
          listLines.set(itemId, create(ListLineSchema, line));
          break;
        }
        case "textGroupCreate": {
          const { groupId, pageId, x, y, width } = change.change.value;
          if (!textGroups.has(groupId) && !this.#deleted.has(`textGroup ${groupId}`)) {
            const made = { placedAt: at, placedBy: this.#memberId };
            const created = { createdAt: at, createdBy: this.#memberId };
            const group = { id: groupId, pageId, x, y, width, ...made, ...created };
            textGroups.set(groupId, create(TextGroupSchema, group));
          }
          break;
        }
        case "textGroupMove": {
          const { groupId, x, y } = change.change.value;
          const group = textGroups.get(groupId);
          if (group) {
            textGroups.set(groupId, { ...group, x, y, placedAt: at, placedBy: this.#memberId });
          }
          break;
        }
        case "textGroupResize": {
          const { groupId, width } = change.change.value;
          const group = textGroups.get(groupId);
          if (group) textGroups.set(groupId, { ...group, width });
          break;
        }
        case "textGroupDelete":
          deleteGroup(change.change.value.groupId);
          break;
        case "textBlockCreate": {
          const { blockId, groupId, order, markdown } = change.change.value;
          const fresh = !textBlocks.has(blockId) && !this.#deleted.has(`textBlock ${blockId}`);
          if (fresh && textGroups.has(groupId)) {
            const created = { createdAt: at, createdBy: this.#memberId };
            const block = { id: blockId, groupId, order, markdown, ...created };
            textBlocks.set(blockId, create(TextBlockSchema, block));
          }
          break;
        }
        case "textBlockEdit": {
          const { blockId, markdown } = change.change.value;
          const block = textBlocks.get(blockId);
          if (block) textBlocks.set(blockId, { ...block, markdown });
          break;
        }
        case "textBlockMove": {
          const { blockId, groupId, order } = change.change.value;
          const block = textBlocks.get(blockId);
          if (block && textGroups.has(groupId))
            textBlocks.set(blockId, { ...block, groupId, order });
          break;
        }
        case "textBlockDelete":
          textBlocks.delete(change.change.value.blockId);
          break;
        case "strokeAdd":
          strokes.set(change.change.value.strokeId, strokeOf(change.change.value, this.#memberId));
          break;
        case "strokeErase":
          for (const id of change.change.value.strokeIds) strokes.delete(id);
          break;
        case "draftCreate":
        case "draftRename":
        case "draftChange":
        case "draftUndoChange":
        case "draftUndoStatement":
        case "draftDiscard":
        case "draftApply":
        case "draftFromVersion":
          applyToDrafts(drafting, change, this.#memberId);
          break;
      }
      for (const pageId of writtenOn) {
        const page = pages.get(pageId);
        if (page) pages.set(pageId, { ...page, changedAt: at });
      }
    }
    const budget = takeOutBudget(spaces, items, listLines, debtStatements, {
      drafts,
      draftChanges,
      versions,
    });
    const inOrder = [...spaces.values()].sort(
      (a, b) => kindOrder[a.kind] - kindOrder[b.kind] || a.id.localeCompare(b.id),
    );
    const caughtUp = this.#status === "up-to-date" || this.#status === "frozen";
    const restoring = caughtUp && this.#restored !== "done";
    return {
      status: restoring ? "catching-up" : this.#status,
      whyFrozen: this.#whyFrozen,
      members: [...this.#members.values()]
        .map(({ member }) => member)
        .sort((a, b) => a.id.localeCompare(b.id)),
      spaces: inOrder.filter(({ archived }) => !archived),
      budget,
      archivedSpaces: inOrder.filter(({ archived }) => archived),
      pages,
      items,
      stickers,
      completions,
      debtStatements,
      listLines,
      textGroups,
      textBlocks,
      strokes,
      inkHeld: this.#store && this.#restored === "done" ? new Set(this.#inkCursors.keys()) : null,
      googleConnection: this.#googleConnections.get(this.#memberId)?.connection ?? null,
      otherCalendars: new Map(
        [...this.#otherCalendars].map(([id, { calendar }]) => [id, calendar]),
      ),
      otherEvents: new Map([...this.#otherEvents].map(([id, { event }]) => [id, event])),
      picturesHere: new Map(this.#picturesHere),
      unsaved: this.#pending.length,
      problems: [...this.#problems],
    };
  }
}

function pagesWrittenOn(
  change: Change["change"],
  known: Pick<SyncState, "stickers" | "textGroups" | "textBlocks" | "strokes">,
): string[] {
  const pageOfGroup = (groupId: string) => known.textGroups.get(groupId)?.pageId;
  const pageOfBlock = (blockId: string) => {
    const block = known.textBlocks.get(blockId);
    return block && pageOfGroup(block.groupId);
  };
  const pages = (() => {
    switch (change.case) {
      case "strokeAdd":
      case "stickerPlace":
      case "textGroupCreate":
        return [change.value.pageId];
      case "strokeErase":
        return change.value.strokeIds.map((id) => known.strokes.get(id)?.pageId);
      case "stickerMove":
      case "stickerRemove":
        return [known.stickers.get(change.value.stickerId)?.pageId];
      case "textGroupMove":
      case "textGroupResize":
      case "textGroupDelete":
      case "textBlockCreate":
        return [pageOfGroup(change.value.groupId)];
      case "textBlockEdit":
      case "textBlockDelete":
        return [pageOfBlock(change.value.blockId)];
      case "textBlockMove":
        return [pageOfBlock(change.value.blockId), pageOfGroup(change.value.groupId)];
      default:
        return [];
    }
  })();
  return [...new Set(pages.filter((pageId) => pageId !== undefined))];
}

const calendarPageKinds = {
  month: PageKind.MONTH,
  week: PageKind.WEEK,
  day: PageKind.DAY,
} as const;

function calendarPageSize(calendar: { kind: "month" | "week" | "day"; date: string }): PageSize {
  if (calendar.kind === "month") return monthPageSize(calendar.date);
  return calendar.kind === "week" ? weekPageSize : pageSizeFor("day");
}

function dayOf(time: EventTime): string {
  return time.allDay ? time.startsOn : localToday(new Date(time.startsAt));
}

const localClock: DayClock = {
  dayOf: (at) => localToday(new Date(at)),
  minutesInto: minutesIntoLocalDay,
};

function placedSticker(sticker: Sticker): PlacedSticker {
  const { id, pageId, itemId, x, y, height, occurrence } = sticker;
  const kind =
    sticker.kind === StickerKind.EVENT
      ? "event"
      : sticker.kind === StickerKind.NOTE
        ? "note"
        : "task";
  return { id, pageId, itemId, kind, x, y, height, occurrence };
}

function onCalendarOf(item: Item): OnCalendar {
  const time = item.kind === ItemKind.EVENT ? eventTimeOf(item) : null;
  if (time) return { kind: "event", time };
  const date = item.kind === ItemKind.TASK && item.date !== "" ? item.date : null;
  return { kind: "task", date, time: item.time === "" ? null : minutesOf(item.time) };
}

function strokeOf(added: StrokeAdd, memberId: string): Stroke {
  const { strokeId, $typeName: _, ...drawn } = added;
  return create(StrokeSchema, { ...drawn, id: strokeId, drawnBy: memberId });
}

function keyOf(row: Row["row"]): { kind: RowKindName; id: string } | null {
  switch (row.case) {
    case undefined:
      return null;
    case "deleted": {
      const kind = rowKindNames[row.value.kind];
      return kind ? { kind, id: row.value.id } : null;
    }
    case "googleConnection":
      return { kind: "googleConnection", id: row.value.memberId };
    default:
      return { kind: row.case, id: row.value.id };
  }
}

type Layout = {
  pages: Map<string, Page>;
  stickers: Sticker[];
  writing?: { pageId: string; box: Box }[];
  notes?: ReadonlySet<string>;
};

function stickerKindOf(item: Item): StickerKind {
  if (item.kind === ItemKind.EVENT) return StickerKind.EVENT;
  return item.kind === ItemKind.NOTE ? StickerKind.NOTE : StickerKind.TASK;
}

function eventTimeOf(item: Item): EventTime | null {
  if (item.startsOn !== "") return { allDay: true, startsOn: item.startsOn, endsOn: item.endsOn };
  if (!item.startsAt || !item.endsAt) return null;
  return { allDay: false, startsAt: timestampMs(item.startsAt), endsAt: timestampMs(item.endsAt) };
}

function retimeEvent(
  time: EventTime,
  from: string,
  date: string,
  minutes: number | null,
): EventTime | null {
  const days = daysBetween(from, date);
  if (minutes === null) {
    if (time.allDay) {
      if (days === 0) return null;
      const { startsOn, endsOn } = time;
      return { allDay: true, startsOn: addDays(startsOn, days), endsOn: addDays(endsOn, days) };
    }
    const last = addDays(localToday(new Date(Math.max(time.endsAt - 1, time.startsAt))), days);
    return { allDay: true, startsOn: date, endsOn: last < date ? date : last };
  }
  const startsAt = momentInLocalDay(date, minutes);
  const length = time.allDay ? 60 * 60 * 1000 : time.endsAt - time.startsAt;
  if (!time.allDay && startsAt === time.startsAt) return null;
  return { allDay: false, startsAt, endsAt: startsAt + length };
}

function timeChange(time: EventTime) {
  const { startsOn, endsOn, startsAt, endsAt } = eventTimeFields(time);
  return {
    startsOn,
    endsOn,
    ...(startsAt === null ? {} : { startsAt: timestampFromMs(startsAt) }),
    ...(endsAt === null ? {} : { endsAt: timestampFromMs(endsAt) }),
  };
}

function namesOf(spaces: Iterable<Space>): string[] {
  return Array.from(spaces)
    .filter(({ kind }) => kind !== SpaceKind.INBOX)
    .map(({ name }) => name);
}

type ChangeInit = MessageInitShape<typeof ChangeSchema>["change"];

type RowKindName =
  | "member"
  | "space"
  | "page"
  | "item"
  | "sticker"
  | "completion"
  | "debtStatement"
  | "budgetDraft"
  | "budgetDraftChange"
  | "budgetVersion"
  | "listLine"
  | "googleConnection"
  | "otherCalendar"
  | "otherEvent"
  | "textGroup"
  | "textBlock"
  | "stroke";

const rowKindNames: Partial<Record<RowKind, RowKindName>> = {
  [RowKind.MEMBER]: "member",
  [RowKind.SPACE]: "space",
  [RowKind.PAGE]: "page",
  [RowKind.ITEM]: "item",
  [RowKind.STICKER]: "sticker",
  [RowKind.COMPLETION]: "completion",
  [RowKind.DEBT_STATEMENT]: "debtStatement",
  [RowKind.BUDGET_DRAFT]: "budgetDraft",
  [RowKind.BUDGET_DRAFT_CHANGE]: "budgetDraftChange",
  [RowKind.BUDGET_VERSION]: "budgetVersion",
  [RowKind.LIST_LINE]: "listLine",
  [RowKind.GOOGLE_CONNECTION]: "googleConnection",
  [RowKind.OTHER_CALENDAR]: "otherCalendar",
  [RowKind.OTHER_EVENT]: "otherEvent",
  [RowKind.TEXT_GROUP]: "textGroup",
  [RowKind.TEXT_BLOCK]: "textBlock",
  [RowKind.STROKE]: "stroke",
};

const kindOrder: Record<SpaceKind, number> = {
  [SpaceKind.INBOX]: 0,
  [SpaceKind.PERSONAL]: 1,
  [SpaceKind.SHARED]: 2,
  [SpaceKind.BUDGET]: 3,
  [SpaceKind.UNSPECIFIED]: 4,
};

function takeOutBudget(
  spaces: Map<string, Space>,
  items: ReadonlyMap<string, Item>,
  listLines: Map<string, ListLine>,
  debtStatements: Map<string, DebtStatement>,
  drafting: Pick<BudgetState, "drafts" | "draftChanges" | "versions">,
): BudgetState | null {
  let space: Space | null = null;
  const budgets = new Set<string>();
  for (const [id, each] of spaces) {
    if (each.kind !== SpaceKind.BUDGET) continue;
    space = each;
    budgets.add(id);
    spaces.delete(id);
  }
  const budgetItems = new Map<string, Item>();
  for (const [id, item] of items) if (budgets.has(item.spaceId)) budgetItems.set(id, item);
  const budgetLines = new Map<string, ListLine>();
  for (const [id, line] of listLines) {
    if (!budgets.has(line.spaceId)) continue;
    budgetLines.set(id, line);
    listLines.delete(id);
  }
  const statements = new Map<string, DebtStatement>();
  for (const [id, statement] of debtStatements) {
    const item = items.get(statement.itemId);
    if (!item || !budgets.has(item.spaceId)) continue;
    statements.set(id, statement);
    debtStatements.delete(id);
  }
  return space
    ? { space, items: budgetItems, listLines: budgetLines, debtStatements: statements, ...drafting }
    : null;
}

function wordLines(spaceId: string, itemId: string, words: string): ChangeInit[] {
  return wordsAsLines(words).map(
    ({ lineId, position, markdown }): ChangeInit => ({
      case: "listLineCreate",
      value: { lineId, spaceId, parentId: itemId, position, markdown },
    }),
  );
}

type Drafting = {
  spaces: ReadonlyMap<string, Space>;
  items: Map<string, Item>;
  listLines: Map<string, ListLine>;
  debtStatements: Map<string, DebtStatement>;
  drafts: Map<string, BudgetDraft>;
  draftChanges: Map<string, BudgetDraftChange>;
  versions: ReadonlyMap<string, BudgetVersion>;
};

function applyToDrafts(drafting: Drafting, made: Change, memberId: string): void {
  const { drafts, draftChanges } = drafting;
  const { at, change } = made;
  const open = (draftId: string) => {
    const draft = drafts.get(draftId);
    return draft && !draft.closedAt ? draft : null;
  };
  switch (change.case) {
    case "draftCreate": {
      const { draftId, name } = change.value;
      if (drafts.has(draftId)) return;
      drafts.set(
        draftId,
        create(BudgetDraftSchema, { id: draftId, name, madeBy: memberId, madeAt: at }),
      );
      return;
    }
    case "draftRename": {
      const draft = open(change.value.draftId);
      if (draft) drafts.set(draft.id, { ...draft, name: change.value.name });
      return;
    }
    case "draftDiscard": {
      const draft = open(change.value.draftId);
      if (!draft) return;
      drafts.delete(draft.id);
      for (const [id, each] of draftChanges) if (each.draftId === draft.id) draftChanges.delete(id);
      return;
    }
    case "draftUndoChange": {
      const { draftId, targetId } = change.value;
      if (open(draftId)) takeBackChange(draftChanges, draftId, targetId);
      return;
    }
    case "draftUndoStatement": {
      const { draftId, itemId } = change.value;
      if (open(draftId)) takeBackStatement(draftChanges, draftId, itemId);
      return;
    }
    case "draftChange": {
      const { draftId, targetId, target, change: kind, fields } = change.value;
      if (!open(draftId)) return;
      const existing = changeTo(draftChanges, draftId, targetId);
      if (kind === BudgetDraftChangeKind.REMOVE) {
        if (existing?.change === BudgetDraftChangeKind.ADD) {
          takeBackChange(draftChanges, draftId, targetId);
          return;
        }
        const id = existing?.id ?? `unsaved ${made.changeId}`;
        draftChanges.set(
          id,
          create(BudgetDraftChangeSchema, { id, draftId, targetId, target, change: kind }),
        );
        return;
      }
      if (existing?.change === BudgetDraftChangeKind.REMOVE) return;
      if (!existing) {
        const id = `unsaved ${made.changeId}`;
        draftChanges.set(
          id,
          create(BudgetDraftChangeSchema, { id, draftId, targetId, target, change: kind, fields }),
        );
        return;
      }
      draftChanges.set(existing.id, { ...existing, fields: mergedFields(existing.fields, fields) });
      return;
    }
    case "draftApply": {
      const draft = open(change.value.draftId);
      const space = [...drafting.spaces.values()].find(({ kind }) => kind === SpaceKind.BUDGET);
      if (!draft || !space) return;
      const plan = budgetPlanNow(drafting, space);
      const drafted = layDraft(plan, draft, draftChanges.values());
      for (const [id, mark] of drafted.marks) {
        const item = drafted.items.get(id);
        const line = drafted.listLines.get(id);
        if (mark === "removed" && plan.items.has(id)) {
          drafting.items.delete(id);
          for (const [lineId, under] of drafting.listLines) {
            if (under.parentId === id) drafting.listLines.delete(lineId);
          }
        } else if (mark === "removed") drafting.listLines.delete(id);
        else if (item) drafting.items.set(id, asMadeThePlan(item, plan, change.value.on));
        else if (line) drafting.listLines.set(id, line);
      }
      for (const [id, statement] of drafted.debtStatements) {
        if (plan.debtStatements.has(id) || !drafting.items.has(statement.itemId)) continue;
        drafting.debtStatements.set(id, { ...statement, setAt: at, setBy: memberId });
      }
      drafts.set(draft.id, { ...draft, closedAt: at });
      return;
    }
    case "draftFromVersion": {
      const { draftId, versionId, name, on } = change.value;
      const version = drafts.has(draftId) ? undefined : drafting.versions.get(versionId);
      const space = [...drafting.spaces.values()].find(({ kind }) => kind === SpaceKind.BUDGET);
      if (!version?.plan || !space) return;
      drafts.set(
        draftId,
        create(BudgetDraftSchema, { id: draftId, name, madeBy: memberId, madeAt: at }),
      );
      const now = budgetPlanNow(drafting, space);
      const plan = create(BudgetPlanSchema, {
        items: [...now.items.values()],
        lines: [...now.listLines.values()],
        statements: latestStatements(now.debtStatements.values()),
      });
      changesBackTo(plan, version.plan, on, newId).forEach((each, index) => {
        const id = `unsaved ${made.changeId} ${index}`;
        draftChanges.set(id, { ...each, id, draftId });
      });
      return;
    }
  }
}

function asMadeThePlan(item: Item, plan: BudgetPlanNow, on: string): Item {
  const byHandNow = item.paidByHand && plan.items.get(item.id)?.paidByHand === false;
  if (!byHandNow || on === "") return item;
  return { ...item, date: dueDateFrom(item.date, item.repeat, on) };
}

function budgetPlanNow(drafting: Drafting, space: Space) {
  const items = new Map([...drafting.items].filter(([, item]) => item.spaceId === space.id));
  const listLines = new Map(
    [...drafting.listLines].filter(([, line]) => line.spaceId === space.id),
  );
  const debtStatements = new Map(
    [...drafting.debtStatements].filter(([, statement]) => items.has(statement.itemId)),
  );
  return { space, items, listLines, debtStatements };
}

function changeTo(
  changes: ReadonlyMap<string, BudgetDraftChange>,
  draftId: string,
  targetId: string,
): BudgetDraftChange | undefined {
  for (const change of changes.values()) {
    if (change.draftId === draftId && change.targetId === targetId) return change;
  }
  return undefined;
}

function takeBackChange(
  changes: Map<string, BudgetDraftChange>,
  draftId: string,
  targetId: string,
): void {
  const taken = changeTo(changes, draftId, targetId);
  if (!taken) return;
  changes.delete(taken.id);
  if (taken.target !== BudgetDraftTarget.ITEM || taken.change !== BudgetDraftChangeKind.ADD) return;
  for (const [id, change] of changes) {
    const under =
      change.draftId === draftId &&
      change.change === BudgetDraftChangeKind.ADD &&
      change.fields.case === "line" &&
      change.fields.value.parentId === targetId;
    if (under) changes.delete(id);
  }
}

function takeBackStatement(
  changes: Map<string, BudgetDraftChange>,
  draftId: string,
  itemId: string,
): void {
  const taken = changeTo(changes, draftId, itemId);
  if (taken?.fields.case !== "item" || !taken.fields.value.statement) return;
  const value = { ...taken.fields.value, statement: undefined };
  const left = Object.entries(value).some(
    ([field, set]) => field !== "$typeName" && set !== undefined,
  );
  if (taken.change === BudgetDraftChangeKind.EDIT && !left) changes.delete(taken.id);
  else changes.set(taken.id, { ...taken, fields: { case: "item", value } });
}

function mergedFields(
  was: BudgetDraftChange["fields"],
  made: DraftChange["fields"],
): BudgetDraftChange["fields"] {
  if (made.case === "item" && was.case === "item") {
    const value = { ...was.value };
    for (const [field, set] of Object.entries(made.value)) {
      if (field !== "$typeName" && set !== undefined) Object.assign(value, { [field]: set });
    }
    return { case: "item", value };
  }
  if (made.case === "line" && was.case === "line") {
    const value = { ...was.value };
    if (made.value.markdown !== undefined) value.markdown = made.value.markdown;
    if (made.value.position !== undefined) value.position = made.value.position;
    return { case: "line", value };
  }
  return was;
}

function blockChangeOf(groupId: string, change: BlockChange): ChangeInit {
  switch (change.kind) {
    case "create": {
      const { blockId, order, markdown } = change;
      return { case: "textBlockCreate", value: { blockId, groupId, order, markdown } };
    }
    case "edit":
      return {
        case: "textBlockEdit",
        value: { blockId: change.blockId, markdown: change.markdown },
      };
    case "move":
      return {
        case: "textBlockMove",
        value: { blockId: change.blockId, groupId, order: change.order },
      };
    case "delete":
      return { case: "textBlockDelete", value: { blockId: change.blockId } };
  }
}
